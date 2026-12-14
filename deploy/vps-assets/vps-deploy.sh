#!/usr/bin/env bash
# Zero-downtime blue-green deploy for any store on its own VPS.
# Store-agnostic: everything comes from /opt/<store>/store.conf.
#
# Usage: /opt/<store>/vps-deploy.sh <image:tag> [smoke_host]
set -euo pipefail

IMAGE_REF="${1:-}"
CONF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${CONF_DIR}/store.conf"

SMOKE_HOST="${2:-https://${STAGING_HOST}}"
: "${STORE:?}" "${APP_DIR:?}" "${PORT_BLUE:?}" "${PORT_GREEN:?}"
if [[ -z "$IMAGE_REF" ]]; then
  echo "Usage: $0 <image:tag> [smoke_host]" >&2
  exit 1
fi

ENV_FILE="${APP_DIR}/.env"
STATIC_ARCHIVE="${APP_DIR}/static-archive"
IMAGE_CACHE_DIR="${APP_DIR}/image-cache"
MEDIA_DIR="${MEDIA_DIR:?}"
LOCK_FILE="/tmp/${STORE}-deploy.lock"
MEM_LIMIT="${CONTAINER_MEM_LIMIT:-1500m}"
MEM_SWAP="${CONTAINER_MEM_SWAP:-2500m}"
CPU_LIMIT="${CONTAINER_CPU_LIMIT:-1.5}"

mkdir -p "$IMAGE_CACHE_DIR" "$STATIC_ARCHIVE" "$MEDIA_DIR" 2>/dev/null || true
[[ -f "$ENV_FILE" ]] || { echo "Missing ${ENV_FILE}" >&2; exit 1; }

exec 9>"$LOCK_FILE"
flock -n 9 || { echo "Another deploy is running — waiting for lock..."; flock 9; }

read_env() {
  grep -E "^$1=" "$ENV_FILE" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true
}
REVALIDATE_SECRET="$(read_env REVALIDATE_SECRET)"

CURRENT_COLOR="none"
[[ -f "${APP_DIR}/active_color" ]] && CURRENT_COLOR="$(tr -d '[:space:]' < "${APP_DIR}/active_color")"

if [[ "$CURRENT_COLOR" == "blue" ]]; then
  NEW_COLOR="green"; NEW_PORT="$PORT_GREEN"; OLD_COLOR="blue"
else
  NEW_COLOR="blue"; NEW_PORT="$PORT_BLUE"; OLD_COLOR="green"
fi
NEW_CONTAINER="${STORE}-${NEW_COLOR}"
OLD_CONTAINER="${STORE}-${OLD_COLOR}"

if docker image inspect "$IMAGE_REF" >/dev/null 2>&1; then
  echo "==> Using local image ${IMAGE_REF}"
else
  echo "==> Pulling ${IMAGE_REF}..."
  docker pull "$IMAGE_REF"
fi

echo "==> Starting ${NEW_CONTAINER} on 127.0.0.1:${NEW_PORT} (mem=${MEM_LIMIT})"
docker rm -f "$NEW_CONTAINER" >/dev/null 2>&1 || true

docker run -d \
  --name "$NEW_CONTAINER" \
  --restart unless-stopped \
  --log-driver json-file \
  --log-opt max-size=20m \
  --log-opt max-file=5 \
  --env-file "$ENV_FILE" \
  -e PORT=3000 \
  -e HOSTNAME=0.0.0.0 \
  -e NEXT_OUTPUT_STANDALONE=true \
  -e SKIP_CLOUDFLARE_PURGE=false \
  -v "${MEDIA_DIR}:${MEDIA_ROOT_CONTAINER:-/var/lib/${STORE}/media}" \
  -v "${IMAGE_CACHE_DIR}:/var/cache/${STORE}-images" \
  -e MEDIA_ROOT="${MEDIA_ROOT_CONTAINER:-/var/lib/${STORE}/media}" \
  -e R2_DISK_CACHE_DIR="/var/cache/${STORE}-images" \
  --memory="$MEM_LIMIT" \
  --memory-swap="$MEM_SWAP" \
  --cpus="$CPU_LIMIT" \
  -p "127.0.0.1:${NEW_PORT}:3000" \
  "$IMAGE_REF"

cleanup_failed_new() {
  echo "❌ Pre-switch verification failed — keeping ${OLD_CONTAINER} live, removing ${NEW_CONTAINER}."
  docker logs --tail 50 "$NEW_CONTAINER" || true
  docker rm -f "$NEW_CONTAINER" >/dev/null 2>&1 || true
  exit 1
}

READY=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 4 "http://127.0.0.1:${NEW_PORT}/api/health?deep=1" >/dev/null 2>&1; then
    READY=1; break
  fi
  sleep 2
done
[[ "$READY" -eq 1 ]] || cleanup_failed_new

echo "==> Pre-switch smoke tests on 127.0.0.1:${NEW_PORT}"
SMOKE_TMP="$(mktemp)"
curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/" -o "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
grep -qiv '^\s*$' "$SMOKE_TMP" >/dev/null || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/shop" -o /dev/null || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/api/search/catalog" -o "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
grep -q '"products"' "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
rm -f "$SMOKE_TMP"

mkdir -p "$STATIC_ARCHIVE"
if docker ps -a --format '{{.Names}}' | grep -qx "$OLD_CONTAINER"; then
  docker cp "${OLD_CONTAINER}:/app/.next/static/." "${STATIC_ARCHIVE}/" 2>/dev/null || true
fi
docker cp "${NEW_CONTAINER}:/app/.next/static/." "${STATIC_ARCHIVE}/" 2>/dev/null || true

echo "==> Switching Caddy upstream to ${NEW_COLOR} (${NEW_PORT})"
sudo "${APP_DIR}/scripts/switch-caddy.sh" "$NEW_PORT"

if [[ -f "${APP_DIR}/current_image" ]]; then
  PREV_IMAGE="$(tr -d '[:space:]' < "${APP_DIR}/current_image")"
  [[ "$PREV_IMAGE" != "$IMAGE_REF" ]] && echo "$PREV_IMAGE" > "${APP_DIR}/previous_image"
fi
echo "$IMAGE_REF" > "${APP_DIR}/current_image"
echo "$NEW_COLOR" > "${APP_DIR}/active_color"

if docker ps -a --format '{{.Names}}' | grep -qx "$OLD_CONTAINER"; then
  echo "==> Stopping old container ${OLD_CONTAINER}"
  docker stop "$OLD_CONTAINER" >/dev/null 2>&1 || true
  docker rm "$OLD_CONTAINER" >/dev/null 2>&1 || true
fi

if [[ -n "$REVALIDATE_SECRET" ]]; then
  echo "==> Revalidating page cache"
  curl -fsS -X POST "http://127.0.0.1:${NEW_PORT}/api/revalidate" \
    -H "Content-Type: application/json" \
    -H "x-revalidate-secret: ${REVALIDATE_SECRET}" \
    -d '{"type":"deploy","table":"deploy"}' >/dev/null || true
fi

echo "==> Warming Home, Shop & categories"
curl -fsS --max-time 15 "http://127.0.0.1:${NEW_PORT}/" >/dev/null || true
curl -fsS --max-time 15 "http://127.0.0.1:${NEW_PORT}/shop" >/dev/null || true
CAT_SLUGS="$(curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/sitemap.xml" | tr '<' '\n' | grep -oE '^loc>https?://[^/]+/category/[^<[:space:]]+' | sed -E 's|^loc>https?://[^/]+||' | head -n 8 || true)"
for p in $CAT_SLUGS; do
  curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}${p}" >/dev/null || true
done

echo "==> Post-switch smoke test via ${SMOKE_HOST}"
curl -fsS --max-time 10 "${SMOKE_HOST}/api/health?deep=1" >/dev/null
SMOKE_TMP2="$(mktemp)"
curl -fsS --max-time 10 "${SMOKE_HOST}/" -o "$SMOKE_TMP2"
curl -fsS --max-time 10 "${SMOKE_HOST}/api/search/catalog" -o "$SMOKE_TMP2"
grep -q '"products"' "$SMOKE_TMP2"
rm -f "$SMOKE_TMP2"

REPO_NAME="${IMAGE_REF%:*}"
OLD_IMAGES="$(docker images "$REPO_NAME" --format '{{.CreatedAt}} {{.Repository}}:{{.Tag}}' | sort -r | awk 'NR>3 {print $NF}' | grep -v '<none>' || true)"
for img in $OLD_IMAGES; do docker rmi "$img" >/dev/null 2>&1 || true; done
docker image prune -f >/dev/null 2>&1 || true
find "$STATIC_ARCHIVE" -type f -mtime +14 -delete 2>/dev/null || true

echo "✅ Deploy complete: ${IMAGE_REF} on ${NEW_COLOR} (${NEW_PORT})"

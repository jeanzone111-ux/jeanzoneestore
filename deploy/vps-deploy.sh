#!/usr/bin/env bash
set -euo pipefail

# Zero-downtime Blue-Green deploy script for TotVogue VPS.
# Usage: /opt/totvogue/vps-deploy.sh <full-image-with-tag> [smoke_host]
#
# Reliability contract (after the Dec-2026 incident where a deploy left ZERO
# containers running because the old container was removed before the new one
# was verified through Caddy):
#   • the old container is NEVER removed until the new one passes health +
#     both local and public smoke through Caddy;
#   • if the public smoke fails and an old container exists, Caddy is switched
#     back to the old port automatically (rollback in <1s, zero downtime);
#   • if there is no old container (cold start / recovery), the new container
#     is kept as long as local deep health passes — we never roll back to nothing.

IMAGE_REF="${1:-}"
SMOKE_HOST="${2:-https://www.totvogue.pk}"
if [[ -z "$IMAGE_REF" ]]; then
  echo "Usage: $0 <image:tag> [smoke_host]" >&2
  exit 1
fi

APP_DIR="/opt/totvogue"
ENV_FILE="${APP_DIR}/.env"
STATIC_ARCHIVE="${APP_DIR}/static-archive"
IMAGE_CACHE_DIR="${APP_DIR}/image-cache"
MEDIA_DISK_DIR="${APP_DIR}/media-disk"
LOCK_FILE="/tmp/totvogue-deploy.lock"
MEM_LIMIT="${CONTAINER_MEM_LIMIT:-1500m}"
MEM_SWAP="${CONTAINER_MEM_SWAP:-2500m}"
CPU_LIMIT="${CONTAINER_CPU_LIMIT:-1.5}"

mkdir -p "$IMAGE_CACHE_DIR" "$MEDIA_DISK_DIR" || true

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing ${ENV_FILE}" >&2
  exit 1
fi

# Enforce single deploy at a time
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "Another deploy is already running. Waiting for lock..."
  flock 9
fi

# Read REVALIDATE_SECRET safely from .env for post-switch cache sync
REVALIDATE_SECRET="$(grep -E '^REVALIDATE_SECRET=' "$ENV_FILE" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)"

CURRENT_COLOR="none"
if [[ -f "${APP_DIR}/active_color" ]]; then
  CURRENT_COLOR="$(cat "${APP_DIR}/active_color" | tr -d '[:space:]')"
fi

if [[ "$CURRENT_COLOR" == "blue" ]]; then
  NEW_COLOR="green"
  NEW_PORT="3002"
  OLD_PORT="3001"
  OLD_CONTAINER="totvogue-blue"
  NEW_CONTAINER="totvogue-green"
else
  NEW_COLOR="blue"
  NEW_PORT="3001"
  OLD_PORT="3002"
  OLD_CONTAINER="totvogue-green"
  NEW_CONTAINER="totvogue-blue"
fi

if docker image inspect "$IMAGE_REF" >/dev/null 2>&1; then
  echo "==> Using prebuilt local image ${IMAGE_REF}..."
else
  echo "==> Pulling ${IMAGE_REF}..."
  docker pull "$IMAGE_REF"
fi

echo "==> Starting ${NEW_CONTAINER} on 127.0.0.1:${NEW_PORT} (mem=${MEM_LIMIT}, swap=${MEM_SWAP})..."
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
  -e R2_DISK_CACHE_DIR=/var/cache/totvogue-images \
  -v "${IMAGE_CACHE_DIR}:/var/cache/totvogue-images" \
  -v "${MEDIA_DISK_DIR}:/var/lib/totvogue/media" \
  --memory="$MEM_LIMIT" \
  --memory-swap="$MEM_SWAP" \
  --cpus="$CPU_LIMIT" \
  -p "127.0.0.1:${NEW_PORT}:3000" \
  "$IMAGE_REF"

old_container_exists() {
  docker ps -a --format '{{.Names}}' | grep -qx "$OLD_CONTAINER"
}

cleanup_failed_new() {
  echo "❌ Pre-switch verification failed — keeping ${OLD_CONTAINER} live and removing ${NEW_CONTAINER}."
  docker logs --tail 50 "$NEW_CONTAINER" || true
  docker rm -f "$NEW_CONTAINER" >/dev/null 2>&1 || true
  exit 1
}

rollback_after_switch() {
  echo "❌ Post-switch verification failed — rolling back Caddy to ${OLD_CONTAINER}:${OLD_PORT}."
  docker logs --tail 50 "$NEW_CONTAINER" || true
  if old_container_exists && docker ps --format '{{.Names}}' | grep -qx "$OLD_CONTAINER"; then
    sudo /opt/totvogue/scripts/switch-caddy.sh "$OLD_PORT"
    docker rm -f "$NEW_CONTAINER" >/dev/null 2>&1 || true
    echo "↩️  Rolled back to ${OLD_CONTAINER} (${OLD_PORT}). Previous image untouched."
    exit 1
  fi
  # No old container to roll back to (cold recovery): keep the new one only if
  # local deep health passes — never leave the host with zero app containers.
  if curl -fsS --max-time 8 "http://127.0.0.1:${NEW_PORT}/api/health?deep=1" >/dev/null 2>&1; then
    echo "⚠️  No previous container to roll back to; keeping ${NEW_CONTAINER} live (local health OK)."
    return 0
  fi
  echo "❌ Post-switch verification failed and no healthy container remains."
  exit 1
}

# 1. Health check loop (deep DB + Next readiness)
READY=0
for i in $(seq 1 30); do
  if curl -fsS --max-time 4 "http://127.0.0.1:${NEW_PORT}/api/health?deep=1" >/dev/null 2>&1; then
    READY=1
    break
  fi
  sleep 2
done
if [[ "$READY" -ne 1 ]]; then
  cleanup_failed_new
fi

# 2. Pre-switch smoke tests directly against new container (temp file avoids curl SIGPIPE under pipefail)
echo "==> Running pre-switch smoke tests on 127.0.0.1:${NEW_PORT}..."
SMOKE_TMP="$(mktemp)"
curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/" -o "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
grep -qi "totvogue" "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/shop" -o /dev/null || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/api/search/catalog" -o "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
grep -q '"products"' "$SMOKE_TMP" || { rm -f "$SMOKE_TMP"; cleanup_failed_new; }
rm -f "$SMOKE_TMP"

# 3. Preserve previous build static files and archive current build static files for open browser tabs
mkdir -p "$STATIC_ARCHIVE"
if old_container_exists; then
  docker cp "${OLD_CONTAINER}:/app/.next/static/." "${STATIC_ARCHIVE}/" 2>/dev/null || true
fi
docker cp "${NEW_CONTAINER}:/app/.next/static/." "${STATIC_ARCHIVE}/" 2>/dev/null || true

# 4. Switch Caddy upstream -> zero-downtime handoff
echo "==> Switching Caddy upstream to ${NEW_COLOR} (${NEW_PORT})..."
sudo /opt/totvogue/scripts/switch-caddy.sh "$NEW_PORT"

# 5. Post-switch smoke test through Caddy external endpoint — BEFORE removing
#    the old container or updating the active pointers, so a failure can
#    roll back instantly.
echo "==> Running post-switch smoke test via ${SMOKE_HOST}..."
if curl -fsS --max-time 15 "${SMOKE_HOST}/api/health?deep=1" >/dev/null \
  && SMOKE_TMP2="$(mktemp)" \
  && curl -fsS --max-time 15 "${SMOKE_HOST}/" -o "$SMOKE_TMP2" \
  && grep -qi "totvogue" "$SMOKE_TMP2" \
  && curl -fsS --max-time 15 "${SMOKE_HOST}/api/search/catalog" -o "$SMOKE_TMP2" \
  && grep -q '"products"' "$SMOKE_TMP2"; then
  rm -f "${SMOKE_TMP2:-}" 2>/dev/null || true
  echo "==> Post-switch smoke passed."
else
  rm -f "${SMOKE_TMP2:-}" 2>/dev/null || true
  rollback_after_switch
fi

# 6. Track rollback history + active pointers only after the switch is proven healthy
if [[ -f "${APP_DIR}/current_image" ]]; then
  PREV_IMAGE="$(cat "${APP_DIR}/current_image" | tr -d '[:space:]')"
  if [[ "$PREV_IMAGE" != "$IMAGE_REF" ]]; then
    echo "$PREV_IMAGE" > "${APP_DIR}/previous_image"
  fi
fi
echo "$IMAGE_REF" > "${APP_DIR}/current_image"
echo "$NEW_COLOR" > "${APP_DIR}/active_color"

# 7. Stop old container after the new one is verified live through Caddy
if old_container_exists; then
  echo "==> Stopping old container ${OLD_CONTAINER}..."
  docker stop "$OLD_CONTAINER" >/dev/null 2>&1 || true
  docker rm "$OLD_CONTAINER" >/dev/null 2>&1 || true
fi

# 8. Sync any DB edits made during the deploy window + warm Home & main categories
if [[ -n "$REVALIDATE_SECRET" ]]; then
  echo "==> Revalidating active container page cache..."
  curl -fsS -X POST "http://127.0.0.1:${NEW_PORT}/api/revalidate" \
    -H "Content-Type: application/json" \
    -H "x-revalidate-secret: ${REVALIDATE_SECRET}" \
    -d '{"type":"deploy","table":"deploy"}' >/dev/null || true
fi

echo "==> Warming up Home, Shop & main category pages..."
curl -fsS --max-time 15 "http://127.0.0.1:${NEW_PORT}/" >/dev/null || true
curl -fsS --max-time 15 "http://127.0.0.1:${NEW_PORT}/shop" >/dev/null || true
CAT_SLUGS="$(curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}/sitemap.xml" | tr '<' '\n' | grep -oE '^loc>https?://[^/]+/category/[^<[:space:]]+' | sed -E 's|^loc>https?://[^/]+||' | head -n 8 || true)"
for p in $CAT_SLUGS; do
  curl -fsS --max-time 10 "http://127.0.0.1:${NEW_PORT}${p}" >/dev/null || true
done

# 9. Clean up old Docker images (keep last 3 tagged images for one-click rollback)
REPO_NAME="${IMAGE_REF%:*}"
OLD_IMAGES="$(docker images "$REPO_NAME" --format '{{.CreatedAt}} {{.Repository}}:{{.Tag}}' | sort -r | awk 'NR>3 {print $NF}' | grep -v '<none>' || true)"
for img in $OLD_IMAGES; do
  docker rmi "$img" >/dev/null 2>&1 || true
done
docker image prune -f >/dev/null 2>&1 || true

# Trim static-archive files older than 14 days so disk stays clean
find "$STATIC_ARCHIVE" -type f -mtime +14 -delete 2>/dev/null || true

echo "✅ Zero-downtime deploy complete: ${IMAGE_REF} active on ${NEW_COLOR} (${NEW_PORT})"

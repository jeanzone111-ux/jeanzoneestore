#!/usr/bin/env bash
set -euo pipefail

# VPS Health, Auto-Heal, Disk, RAM, Image Cache (20 GB Cap), and SSL Expiry Monitor
# Runs from /etc/cron.d/totvogue-monitor every 2 minutes (root).
#
# Auto-heal (RULE: never leave the store without a healthy origin):
#   1. If the active app container is missing/stopped/unhealthy → start/restart
#      it; if the standby (other colour) container is healthy → switch Caddy to
#      it instantly; otherwise cold-start the active colour from current_image.
#   2. If the app is up but the DB check returns 503 and the Supabase project
#      services (db/rest/auth) are UNHEALTHY → restart the Supabase project via
#      the Management API (rate-limited, max once per 10 minutes).
#   3. Every alert still goes to the log + optional ALERT_WEBHOOK_URL.
#
# Supabase Management credentials (optional) live root-only in:
#   /etc/totvogue-monitor.env
#   SUPABASE_PROJECT_REF=...
#   SUPABASE_MGMT_TOKEN=...
#   ALERT_WEBHOOK_URL=... (also read from /opt/totvogue/.env)

CACHE_DIR="/opt/totvogue/image-cache"
SOFT_LIMIT_BYTES=$((18 * 1024 * 1024 * 1024)) # 18 GB prune trigger (strictly < 20 GB cap)
TARGET_BYTES=$((16 * 1024 * 1024 * 1024))     # prune down to 16 GB
LOG_FILE="/var/log/totvogue-monitor.log"
ENV_FILE="/opt/totvogue/.env"
APP_DIR="/opt/totvogue"
STATE_DIR="/var/lib/totvogue-monitor"
MONITOR_ENV="/etc/totvogue-monitor.env"
SUPABASE_COOLDOWN_SECS=600

mkdir -p "$STATE_DIR"

# Load optional root-only monitor credentials without failing when absent.
if [[ -f "$MONITOR_ENV" ]]; then
  # shellcheck disable=SC1090
  source "$MONITOR_ENV" || true
fi

log() {
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] $*" >> "$LOG_FILE"
}

alert() {
  local msg="$1"
  log "ALERT: $msg"
  local webhook="${ALERT_WEBHOOK_URL:-}"
  if [[ -z "$webhook" && -f "$ENV_FILE" ]]; then
    webhook="$(grep -E '^ALERT_WEBHOOK_URL=' "$ENV_FILE" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)"
  fi
  if [[ -n "$webhook" ]]; then
    curl -fsS --max-time 8 -X POST -H "Content-Type: application/json" \
      -d "{\"text\":\"[TotVogue VPS] ${msg}\"}" "$webhook" >/dev/null 2>&1 || true
  fi
}

active_color() {
  if [[ -f "${APP_DIR}/active_color" ]]; then
    tr -d '[:space:]' < "${APP_DIR}/active_color"
  else
    echo "blue"
  fi
}

color_port() {
  [[ "$1" == "green" ]] && echo 3002 || echo 3001
}

app_healthy() {
  local port="$1"
  curl -fsS --max-time 5 "http://127.0.0.1:${port}/api/health?deep=1" >/dev/null 2>&1
}

start_color_container() {
  local color="$1"
  local port
  port="$(color_port "$color")"
  local name="totvogue-${color}"
  local image=""
  [[ -f "${APP_DIR}/current_image" ]] && image="$(tr -d '[:space:]' < "${APP_DIR}/current_image")"
  if [[ -z "$image" ]] || ! docker image inspect "$image" >/dev/null 2>&1; then
    log "Auto-heal: no usable current_image to start ${name}"
    return 1
  fi
  docker rm -f "$name" >/dev/null 2>&1 || true
  log "Auto-heal: cold-starting ${name} on ${port} from ${image}"
  docker run -d \
    --name "$name" \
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
    -v "${APP_DIR}/image-cache:/var/cache/totvogue-images" \
    -v "${APP_DIR}/media-disk:/var/lib/totvogue/media" \
    --memory="${CONTAINER_MEM_LIMIT:-1500m}" \
    --memory-swap="${CONTAINER_MEM_SWAP:-2500m}" \
    --cpus="${CONTAINER_CPU_LIMIT:-1.5}" \
    -p "127.0.0.1:${port}:3000" \
    "$image" >/dev/null 2>&1 || return 1
  for _ in $(seq 1 15); do
    if app_healthy "$port"; then return 0; fi
    sleep 2
  done
  return 1
}

heal_app() {
  local active
  active="$(active_color)"
  local active_port other_color other_port
  active_port="$(color_port "$active")"
  [[ "$active" == "green" ]] && other_color="blue" || other_color="green"
  other_port="$(color_port "$other_color")"

  log "Auto-heal: app unhealthy on active ${active} (${active_port}) — diagnosing"
  alert "App health check failed on active ${active} (${active_port}) — attempting auto-heal"

  # 1. If the standby colour is actually healthy, switch traffic to it instantly.
  if app_healthy "$other_port"; then
    log "Auto-heal: standby ${other_color} (${other_port}) is healthy — switching Caddy"
    if /opt/totvogue/scripts/switch-caddy.sh "$other_port" >/dev/null 2>&1; then
      echo "$other_color" > "${APP_DIR}/active_color"
      if [[ -f "${APP_DIR}/current_image" ]]; then
        docker inspect --format '{{.Config.Image}}' "totvogue-${other_color}" > "${APP_DIR}/current_image" 2>/dev/null || true
      fi
      log "Auto-heal: switched Caddy to ${other_color} (${other_port})"
      alert "Auto-heal switched traffic to standby ${other_color} (${other_port})"
      return 0
    fi
  fi

  # 2. Restart the active container if it exists (running-but-sick or stopped).
  local active_name="totvogue-${active}"
  if docker ps -a --format '{{.Names}}' | grep -qx "$active_name"; then
    if docker ps --format '{{.Names}}' | grep -qx "$active_name"; then
      log "Auto-heal: restarting ${active_name}"
      docker restart "$active_name" >/dev/null 2>&1 || true
    else
      log "Auto-heal: starting stopped ${active_name}"
      docker start "$active_name" >/dev/null 2>&1 || true
    fi
    for _ in $(seq 1 15); do
      if app_healthy "$active_port"; then
        log "Auto-heal: ${active_name} recovered after restart"
        alert "Auto-heal restarted ${active_name} — recovered"
        return 0
      fi
      sleep 2
    done
  fi

  # 3. Cold-start the active colour from current_image (container was removed).
  if start_color_container "$active"; then
    log "Auto-heal: cold-started ${active_name} (${active_port}) successfully"
    alert "Auto-heal cold-started ${active_name} (${active_port}) — recovered"
    return 0
  fi

  # 4. Last resort: ensure Caddy points at the active port and report.
  alert "Auto-heal FAILED for ${active_name} (${active_port}) — manual intervention required"
  return 1
}

heal_supabase_if_down() {
  local ref="${SUPABASE_PROJECT_REF:-}"
  local token="${SUPABASE_MGMT_TOKEN:-}"
  [[ -z "$ref" || -z "$token" ]] && return 0

  # The app local deep health is already failing here. Ask the control plane
  # whether the project's services are actually down before touching anything.
  local health_json
  health_json="$(curl -fsS --max-time 12 \
    -H "Authorization: Bearer ${token}" \
    "https://api.supabase.com/v1/projects/${ref}/health?services=db&services=rest&services=auth" 2>/dev/null || true)"
  [[ -z "$health_json" ]] && return 0

  if ! echo "$health_json" | grep -q '"healthy":false'; then
    log "Auto-heal: Supabase control plane reports services not unhealthy; skipping project restart"
    return 0
  fi

  local now last=0
  now="$(date +%s)"
  [[ -f "${STATE_DIR}/supabase_restart_at" ]] && last="$(cat "${STATE_DIR}/supabase_restart_at" 2>/dev/null || echo 0)"
  if [[ $((now - last)) -lt $SUPABASE_COOLDOWN_SECS ]]; then
    log "Auto-heal: Supabase project ${ref} unhealthy but restart cooldown active"
    return 0
  fi

  log "Auto-heal: Supabase project ${ref} services UNHEALTHY — requesting platform restart"
  alert "Supabase project ${ref} services unhealthy — requesting platform restart"
  echo "$now" > "${STATE_DIR}/supabase_restart_at"
  if curl -fsS --max-time 20 -X POST \
    -H "Authorization: Bearer ${token}" \
    "https://api.supabase.com/v1/projects/${ref}/restart" >/dev/null 2>&1; then
    log "Auto-heal: Supabase restart request accepted for ${ref}"
    alert "Supabase restart accepted for ${ref}; will re-check on next run"
  else
    alert "Supabase restart request FAILED for ${ref}"
  fi
}

# 1. Enforce 20 GB NVMe image cache cap (LRU prune oldest accessed files first)
if [[ -d "$CACHE_DIR" ]]; then
  CURRENT_BYTES="$(du -sb "$CACHE_DIR" | awk '{print $1}')"
  if [[ "$CURRENT_BYTES" -gt "$SOFT_LIMIT_BYTES" ]]; then
    log "Image cache at ${CURRENT_BYTES} bytes (>18 GB) — pruning oldest files..."
    # Print "atime_epoch size path", sort ascending (oldest accessed first), delete until <= 16 GB
    FREED=0
    NEED_FREE=$((CURRENT_BYTES - TARGET_BYTES))
    while IFS=$'\t' read -r _atime size filepath; do
      [[ -f "$filepath" ]] || continue
      rm -f "$filepath" "${filepath%.bin}.meta.json" 2>/dev/null || true
      FREED=$((FREED + size))
      if [[ "$FREED" -ge "$NEED_FREE" ]]; then
        break
      fi
    done < <(find "$CACHE_DIR" -type f -name '*.bin' -printf '%A@\t%s\t%p\n' | sort -n)
    log "Pruned ${FREED} bytes from image cache cleanly."
  fi
fi

# 2. Disk & RAM usage checks
DISK_PCT="$(df -P / | awk 'NR==2 {gsub(/%/,"",$5); print $5}')"
if [[ "$DISK_PCT" -ge 85 ]]; then
  alert "Root disk usage high: ${DISK_PCT}%"
fi

MEM_PCT="$(free | awk '/Mem:/ {printf "%.0f", ($3/$2)*100}')"
if [[ "$MEM_PCT" -ge 88 ]]; then
  alert "Memory usage high: ${MEM_PCT}%"
fi

# 3. Uptime check + auto-heal (local container + live HTTPS health)
ACTIVE="$(active_color)"
PORT="$(color_port "$ACTIVE")"

if ! app_healthy "$PORT"; then
  if [[ -f "${STATE_DIR}/app_down_since" ]]; then
    # Still down from a previous cycle — retry heal (never give up silently).
    heal_app || true
  else
    date -u '+%Y-%m-%dT%H:%M:%SZ' > "${STATE_DIR}/app_down_since"
    heal_app || true
  fi
  if app_healthy "$PORT"; then
    rm -f "${STATE_DIR}/app_down_since"
  else
    # Local health still failing — maybe the DB itself is down. Ask Supabase to restart.
    heal_supabase_if_down
  fi
fi

if ! curl -fsS --max-time 8 "https://www.totvogue.pk/api/health" >/dev/null 2>&1; then
  alert "Public HTTPS health check failed for https://www.totvogue.pk/api/health"
fi

# 4. SSL Certificate expiry check (< 15 days warning)
NOW_EPOCH="$(date +%s)"
for host in www.totvogue.pk img.totvogue.pk api.totvogue.pk; do
  END_DATE="$(openssl s_client -connect 127.0.0.1:443 -servername "$host" </dev/null 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2 || true)"
  if [[ -z "$END_DATE" ]]; then
    alert "Could not read TLS certificate for ${host}"
    continue
  fi
  EXP_EPOCH="$(date -d "$END_DATE" +%s 2>/dev/null || echo 0)"
  DAYS_LEFT=$(( (EXP_EPOCH - NOW_EPOCH) / 86400 ))
  if [[ "$DAYS_LEFT" -lt 15 ]]; then
    alert "SSL cert expiring soon for ${host}: ${DAYS_LEFT} days left"
  fi
done

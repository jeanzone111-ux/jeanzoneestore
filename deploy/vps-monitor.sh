#!/usr/bin/env bash
set -euo pipefail

# VPS Health, Disk, RAM, Image Cache (20 GB Cap), and SSL Expiry Monitor
# Intended for /etc/cron.d/totvogue-monitor every 5 minutes.

CACHE_DIR="/opt/totvogue/image-cache"
SOFT_LIMIT_BYTES=$((18 * 1024 * 1024 * 1024)) # 18 GB prune trigger (strictly < 20 GB cap)
TARGET_BYTES=$((16 * 1024 * 1024 * 1024))     # prune down to 16 GB
LOG_FILE="/var/log/totvogue-monitor.log"
ENV_FILE="/opt/totvogue/.env"

log() {
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] $*" >> "$LOG_FILE"
}

alert() {
  local msg="$1"
  log "ALERT: $msg"
  if [[ -f "$ENV_FILE" ]]; then
    local webhook
    webhook="$(grep -E '^ALERT_WEBHOOK_URL=' "$ENV_FILE" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)"
    if [[ -n "$webhook" ]]; then
      curl -fsS --max-time 8 -X POST -H "Content-Type: application/json" \
        -d "{\"text\":\"[TotVogue VPS] ${msg}\"}" "$webhook" >/dev/null 2>&1 || true
    fi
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

# 3. Uptime check (local container + live HTTPS health)
PORT="3001"
if [[ -f /opt/totvogue/active_color ]] && [[ "$(tr -d '[:space:]' < /opt/totvogue/active_color)" == "green" ]]; then
  PORT="3002"
fi

if ! curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/api/health?deep=1" >/dev/null 2>&1; then
  alert "Local health check failed on port ${PORT}"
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

#!/usr/bin/env bash
# Install daily DB backup + 2-minute health/disk/RAM/SSL monitor cron jobs.
# Idempotent, root. Checks the scripts exist in APP_DIR before installing.
#
# Usage: sudo bash vps-ops-cron.sh [APP_DIR]   (default: /opt/totvogue)
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Run as root" >&2
  exit 1
fi

APP_DIR="${1:-/opt/totvogue}"
STORE="$(basename "$APP_DIR")"

if [[ ! -f "${APP_DIR}/vps-backup-db.sh" || ! -f "${APP_DIR}/vps-monitor.sh" ]]; then
  echo "ERROR: ${APP_DIR}/vps-backup-db.sh and vps-monitor.sh must exist first" >&2
  exit 1
fi
chmod +x "${APP_DIR}/vps-backup-db.sh" "${APP_DIR}/vps-monitor.sh"

cat > "/etc/cron.d/${STORE}-backup-db" <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 3 * * * root ${APP_DIR}/vps-backup-db.sh >> /var/log/${STORE}-backup.log 2>&1
EOF
chmod 644 "/etc/cron.d/${STORE}-backup-db"

cat > "/etc/cron.d/${STORE}-monitor" <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/2 * * * * root ${APP_DIR}/vps-monitor.sh >> /var/log/${STORE}-monitor-cron.log 2>&1
EOF
chmod 644 "/etc/cron.d/${STORE}-monitor"

# Auto-retry any failed Store -> POS product sync events every 5 minutes (no-op if sync OFF or outbox empty)
cat > "/etc/cron.d/${STORE}-pos-outbox" <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/5 * * * * root bash -lc 'source ${APP_DIR}/.env 2>/dev/null || true; [ -n "\${REVALIDATE_SECRET:-}" ] && [ -n "\${NEXT_PUBLIC_SITE_URL:-}" ] && curl -fsS -m 20 -X POST "\${NEXT_PUBLIC_SITE_URL%/}/api/sync/catalog-outbox" -H "x-revalidate-secret: \${REVALIDATE_SECRET}" -H "Content-Type: application/json" -d "{}" >> /var/log/${STORE}-pos-outbox.log 2>&1 || true'
EOF
chmod 644 "/etc/cron.d/${STORE}-pos-outbox"

cat > "/etc/logrotate.d/${STORE}-ops" <<EOF
/var/log/${STORE}-backup.log /var/log/${STORE}-monitor.log /var/log/${STORE}-monitor-cron.log {
    weekly
    rotate 8
    compress
    missingok
    notifempty
    copytruncate
}
EOF

systemctl reload cron 2>/dev/null || systemctl restart cron 2>/dev/null || true
echo "==> cron installed for ${APP_DIR}"
echo "    DB backup daily 03:15 -> ${APP_DIR}/backups/db"
echo "    Monitor every 2 min (alerts via ALERT_WEBHOOK_URL in /etc/${STORE}-monitor.env or .env)"

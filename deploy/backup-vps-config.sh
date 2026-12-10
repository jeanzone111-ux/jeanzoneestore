#!/usr/bin/env bash
set -euo pipefail

# Off-server backup of TotVogue VPS config & runtime env (keeps secrets OUTSIDE git).
# Stores backups in ~/.backups/totvogue-vps/ on your local Mac.

VPS_HOST="${VPS_HOST:-80.190.84.110}"
SSH_KEY="${VPS_ADMIN_SSH_KEY_PATH:-$HOME/.ssh/totvogue_vps_ed25519}"
STAMP="$(date '+%Y%m%d-%H%M%S')"
OUT_DIR="${HOME}/.backups/totvogue-vps/${STAMP}"

mkdir -p "$OUT_DIR"
chmod 700 "${HOME}/.backups" "${HOME}/.backups/totvogue-vps" "$OUT_DIR"

ssh -i "$SSH_KEY" -o IPQoS=none "root@${VPS_HOST}" \
  'tar -czf - /etc/caddy /etc/docker/daemon.json /etc/cron.d/totvogue-monitor /etc/logrotate.d/totvogue-monitor /etc/ssh/sshd_config.d /opt/totvogue/.env /opt/totvogue/*.sh /opt/totvogue/scripts 2>/dev/null' \
  > "${OUT_DIR}/totvogue-vps-backup.tar.gz"

chmod 600 "${OUT_DIR}/totvogue-vps-backup.tar.gz"
ls -lh "${OUT_DIR}/totvogue-vps-backup.tar.gz"
echo "✅ Off-server backup saved to ${OUT_DIR}/totvogue-vps-backup.tar.gz"

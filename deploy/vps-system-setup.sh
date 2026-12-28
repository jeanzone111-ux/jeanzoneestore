#!/usr/bin/env bash
# One-time Ubuntu 24.04 VPS system setup — STORE-AGNOSTIC.
#
# Values come from env-backups/<store>.env.local via scripts/vps-exec.mjs:
#   STORE, APP_DIR, MEDIA_DIR, PORT_BLUE, PORT_GREEN, PUBKEY
# Nothing is hardcoded, so this same file provisions every store's box
# (RULE SHARED1 / ISO-ALL1: same code, isolated values).
set -euo pipefail

: "${STORE:?STORE required}"
: "${APP_DIR:?APP_DIR required}"
MEDIA_DIR="${MEDIA_DIR:-${APP_DIR}/media}"
PORT_BLUE="${PORT_BLUE:-3001}"
PORT_GREEN="${PORT_GREEN:-3002}"

echo "==> [${STORE}] system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg ufw fail2ban jq rsync unzip htop

# 1. Swap safety net for dual-container (blue+green) deploys.
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "    swap 2G added"
fi

# 2. Docker (with capped logs so a noisy container never fills the disk).
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
install -d /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "20m", "max-file": "5" }
}
EOF
systemctl enable --now docker

# 3. Caddy (own TLS, ZeroSSL RSA2048 like the flagship for older Android trust).
if ! command -v caddy >/dev/null 2>&1; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

# 3b. Caddy rate_limit module (xcaddy) — required by the Caddyfile `rate_limit` zones.
if ! caddy list-modules 2>/dev/null | grep -q '^http.handlers.rate_limit$'; then
  apt-get install -y golang-go
  export GOPATH=/root/go
  export PATH="$PATH:/root/go/bin:/usr/local/go/bin"
  command -v xcaddy >/dev/null 2>&1 || go install github.com/caddyserver/xcaddy/cmd/xcaddy@latest
  xcaddy build --with github.com/mholt/caddy-ratelimit --output /usr/bin/caddy
fi
if getent passwd caddy >/dev/null 2>&1; then
  install -d -m 750 -o caddy -g caddy /var/log/caddy
else
  install -d -m 750 /var/log/caddy
fi

# 4. Firewall — SSH/HTTP/HTTPS only.
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# 5. fail2ban: sshd + Caddy HTTP (401/403/429 + scanner 400/404/405 bursts).
cat > /etc/fail2ban/filter.d/caddy-http-auth.conf <<'EOF'
[Definition]
failregex = ^.*"remote_ip":"<HOST>".*"status":(401|403|429)[,}].*$
ignoreregex =
EOF
cat > /etc/fail2ban/filter.d/caddy-http-scan.conf <<'EOF'
[Definition]
failregex = ^.*"remote_ip":"<HOST>".*"status":(400|404|405)[,}].*$
ignoreregex =
EOF
cat > /etc/fail2ban/jail.d/99-caddy-http.local <<'EOF'
[DEFAULT]
ignoreip = 127.0.0.1/8 ::1

[sshd]
enabled = true

[caddy-http-auth]
enabled = true
port = http,https
filter = caddy-http-auth
logpath = /var/log/caddy/*-access.log
maxretry = 10
findtime = 60
bantime = 3600
bantime.increment = true
banaction = iptables-allports

[caddy-http-scan]
enabled = true
port = http,https
filter = caddy-http-scan
logpath = /var/log/caddy/*-access.log
maxretry = 30
findtime = 60
bantime = 1800
bantime.increment = true
banaction = iptables-allports
EOF
systemctl enable --now fail2ban

# 6. deploy user: docker group + key-only SSH (key installed by access bootstrap).
usermod -aG docker deploy 2>/dev/null || true
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh

# 7. Per-store directory layout (identical shape everywhere, isolated values).
install -d "${APP_DIR}" "${APP_DIR}/static-archive" "${APP_DIR}/image-cache" "${APP_DIR}/scripts" "${APP_DIR}/backups"
install -d "${MEDIA_DIR}" "${MEDIA_DIR}/product-images"
chown -R deploy:deploy "${APP_DIR}"
chmod 755 "${APP_DIR}/static-archive" "${APP_DIR}/image-cache" "${MEDIA_DIR}"
# Media is written by the app container (uid 1001 in the standalone image).
chown -R 1001:1001 "${APP_DIR}/image-cache" "${MEDIA_DIR}"
chmod 775 "${MEDIA_DIR}" "${MEDIA_DIR}/product-images"

# 8. Initial Caddy upstream state (503 until the first blue container is up).
if [[ ! -f "/etc/caddy/${STORE}-app-proxy.caddy" ]]; then
  printf 'respond "%s VPS initializing" 503\n' "${STORE}" > "/etc/caddy/${STORE}-app-proxy.caddy"
fi
if [[ ! -f "/etc/caddy/${STORE}-static-proxy.caddy" ]]; then
  printf 'respond 404\n' > "/etc/caddy/${STORE}-static-proxy.caddy"
fi

# 9. Deploy user may only reload Caddy through the one switch script.
cat > "/etc/sudoers.d/${STORE}-deploy-switch" <<EOF
deploy ALL=(root) NOPASSWD: ${APP_DIR}/scripts/switch-caddy.sh
EOF
chmod 440 "/etc/sudoers.d/${STORE}-deploy-switch"
visudo -cf "/etc/sudoers.d/${STORE}-deploy-switch" >/dev/null

echo "==> [${STORE}] versions"
docker --version
caddy version
ufw status | head -6
free -h | sed -n 2p
df -h / | tail -1
echo "==> [${STORE}] SYSTEM SETUP DONE"

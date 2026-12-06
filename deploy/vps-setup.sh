#!/usr/bin/env bash
set -euo pipefail

# First-time Ubuntu 24.04 VPS setup script (run once as root).
# Installs Docker, Caddy, UFW firewall, swap (2G safety net), and creates
# limited-rights `deploy` user with SSH key-only login.

DEPLOY_PUBKEY="${1:-}"

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg ufw fail2ban jq

# 1. Add 2G swap if missing (protects 4 GB target during dual-container deploys)
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# 2. Install Docker + log rotation cap
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "20m",
    "max-file": "5"
  }
}
EOF
systemctl enable --now docker

# 3. Install Caddy
if ! command -v caddy >/dev/null 2>&1; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

# 4. Firewall: allow SSH, HTTP, HTTPS only
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# 5. Create limited `deploy` user (docker access + passwordless switch-caddy only)
if ! id deploy >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash deploy
fi
usermod -aG docker deploy

mkdir -p /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
if [[ -n "$DEPLOY_PUBKEY" ]]; then
  grep -qxF "$DEPLOY_PUBKEY" /home/deploy/.ssh/authorized_keys 2>/dev/null || echo "$DEPLOY_PUBKEY" >> /home/deploy/.ssh/authorized_keys
fi
chmod 600 /home/deploy/.ssh/authorized_keys 2>/dev/null || true
chown -R deploy:deploy /home/deploy/.ssh

# 6. Prepare /opt/totvogue directories & initial Caddy upstream state
mkdir -p /opt/totvogue/static-archive /opt/totvogue/image-cache /opt/totvogue/scripts /etc/caddy
chown -R deploy:deploy /opt/totvogue
chown 1001:1001 /opt/totvogue/image-cache
chmod 755 /opt/totvogue/static-archive /opt/totvogue/image-cache

if [[ ! -f /etc/caddy/totvogue-app-proxy.caddy ]]; then
  printf 'respond "TotVogue VPS initializing" 503\n' > /etc/caddy/totvogue-app-proxy.caddy
fi
if [[ ! -f /etc/caddy/totvogue-static-proxy.caddy ]]; then
  printf 'respond 404\n' > /etc/caddy/totvogue-static-proxy.caddy
fi

# 7. Allow `deploy` user passwordless sudo ONLY for switch-caddy.sh (zero full root rights)
cat > /etc/sudoers.d/totvogue-deploy <<'EOF'
deploy ALL=(root) NOPASSWD: /opt/totvogue/scripts/switch-caddy.sh
EOF
chmod 440 /etc/sudoers.d/totvogue-deploy
visudo -cf /etc/sudoers.d/totvogue-deploy

echo "ALL DONE — copy deploy/Caddyfile.staging -> /etc/caddy/Caddyfile, deploy/switch-caddy.sh -> /opt/totvogue/scripts/switch-caddy.sh, deploy/vps-deploy.sh & deploy/vps-rollback.sh -> /opt/totvogue/, chmod +x them, and place /opt/totvogue/.env before first deploy."

#!/usr/bin/env bash
# VPS HTTP hardening (idempotent, root) — apply on an EXISTING store VPS.
#
# 1. Builds Caddy with the rate_limit plugin (github.com/mholt/caddy-ratelimit)
#    via xcaddy if the module is missing (Caddyfile uses `rate_limit { ... }`).
# 2. Creates /var/log/caddy (Caddy access logs written per Caddyfile).
# 3. Installs fail2ban jails that watch Caddy access logs and ban scanner /
#    auth-abuse IPs (401/403/429 + 400/404/405 bursts) via iptables/ufw.
# 4. Reloads fail2ban + Caddy (only if the Caddyfile validates).
#
# Run:  sudo bash vps-http-hardening.sh
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Run as root (sudo bash vps-http-hardening.sh)" >&2
  exit 1
fi

# --- 1. Caddy with rate_limit module ---------------------------------------
if ! command -v caddy >/dev/null 2>&1; then
  echo "ERROR: caddy is not installed — run the system setup script first." >&2
  exit 1
fi

if ! caddy list-modules 2>/dev/null | grep -q '^http.handlers.rate_limit$'; then
  echo "==> Building Caddy with rate_limit plugin via xcaddy (may take 1-3 min)..."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y golang-go
  export GOPATH=/root/go
  export PATH="$PATH:/root/go/bin:/usr/local/go/bin"
  if ! command -v xcaddy >/dev/null 2>&1; then
    go install github.com/caddyserver/xcaddy/cmd/xcaddy@latest
  fi
  xcaddy build --with github.com/mholt/caddy-ratelimit --output /usr/bin/caddy
  caddy list-modules 2>/dev/null | grep -q '^http.handlers.rate_limit$'
  echo "==> Caddy rebuilt: $(caddy version)"
else
  echo "==> Caddy already has http.handlers.rate_limit"
fi

# --- 2. Access log directory ------------------------------------------------
if getent passwd caddy >/dev/null 2>&1; then
  install -d -m 750 -o caddy -g caddy /var/log/caddy
else
  install -d -m 750 /var/log/caddy
fi

# --- 3. fail2ban: Caddy HTTP jails -----------------------------------------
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
fail2ban-client reload >/dev/null 2>&1 || systemctl restart fail2ban

# --- 4. Validate + reload Caddy --------------------------------------------
if [[ -f /etc/caddy/Caddyfile ]]; then
  caddy fmt --overwrite /etc/caddy/Caddyfile >/dev/null 2>&1 || true
  if caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
    systemctl reload caddy
    echo "==> Caddy reloaded"
  else
    echo "WARN: /etc/caddy/Caddyfile failed validation — not reloading (check rate_limit syntax)" >&2
  fi
fi

echo "==> HTTP hardening applied"
fail2ban-client status caddy-http-auth 2>/dev/null | head -8 || true
fail2ban-client status caddy-http-scan 2>/dev/null | head -8 || true

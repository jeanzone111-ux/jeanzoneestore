#!/usr/bin/env bash
# First-touch access bootstrap for a fresh Contabo VPS (per store).
# Run as root over password auth ONCE; afterwards only key auth is used.
#
# Template values are injected by scripts/vps-bootstrap.mjs from
# env-backups/<store>.env.local — never hardcode a store's values here.
set -euo pipefail

STORE="${STORE:?STORE is required}"
PUBKEY="${PUBKEY:?PUBKEY is required}"

echo "==> [${STORE}] installing root + deploy keys"

install -d -m 700 /root/.ssh
touch /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
if ! grep -qF "$PUBKEY" /root/.ssh/authorized_keys; then
  echo "$PUBKEY" >> /root/.ssh/authorized_keys
  echo "    root: key added"
else
  echo "    root: key already present"
fi

if ! id -u deploy >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" deploy
  echo "    user deploy created"
fi
usermod -aG sudo deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
if ! grep -qF "$PUBKEY" /home/deploy/.ssh/authorized_keys; then
  echo "$PUBKEY" >> /home/deploy/.ssh/authorized_keys
  echo "    deploy: key added"
else
  echo "    deploy: key already present"
fi

# Passwordless sudo for the deploy pipeline (explicit, store-scoped file).
echo 'deploy ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/90-${STORE}-deploy
chmod 440 /etc/sudoers.d/90-${STORE}-deploy
visudo -cf /etc/sudoers.d/90-${STORE}-deploy >/dev/null

# Root may keep a password for console rescue, but SSH root login stops being
# password-authenticated once the key works.
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin prohibit-password/' /etc/ssh/sshd_config
sed -i 's/^#\?PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config
sshd -t && systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true

echo "==> [${STORE}] done"
whoami
grep -E '^(PermitRootLogin|PubkeyAuthentication)' /etc/ssh/sshd_config

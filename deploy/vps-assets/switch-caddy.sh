#!/usr/bin/env bash
# Safely switches the Caddy active upstream between blue and green.
# Store-agnostic: reads /opt/<store>/store.conf (generated from
# env-backups/<store>.env.local). No hardcoded store, dir or port.
#
# sudo rights for the deploy user are limited to THIS script only.
set -euo pipefail

TARGET_PORT="${1:-}"
CONF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck disable=SC1091
source "${CONF_DIR}/store.conf"

APP_CONF="/etc/caddy/${STORE}-app-proxy.caddy"
STATIC_CONF="/etc/caddy/${STORE}-static-proxy.caddy"
STATIC_ARCHIVE="${APP_DIR}/static-archive"

case "${TARGET_PORT}" in
  "${PORT_BLUE}"|"${PORT_GREEN}") ;;
  *) echo "Usage: $0 <${PORT_BLUE}|${PORT_GREEN}>" >&2; exit 1 ;;
esac

CADDY_APP_TARGET="127.0.0.1:${TARGET_PORT}"

cat > "${APP_CONF}.tmp" <<EOF
reverse_proxy ${CADDY_APP_TARGET} {
	header_up Host {host}
	header_up X-Real-IP {remote_host}
	header_up X-Forwarded-Proto {scheme}
}
EOF

# Static chunks come from the new container; if it has already restarted past
# that build, serve the archived copy so open tabs never break. Never mark a 404
# as immutable.
cat > "${STATIC_CONF}.tmp" <<EOF
reverse_proxy 127.0.0.1:${TARGET_PORT} {
	@notFound status 404
	handle_response @notFound {
		root * ${STATIC_ARCHIVE}
		uri strip_prefix /_next/static
		@archived file
		handle @archived {
			header Cache-Control "public, max-age=31536000, immutable"
			file_server
		}
		handle {
			header Cache-Control "no-store, no-cache, must-revalidate"
			respond 404
		}
	}
}
EOF

mv "${APP_CONF}.tmp" "${APP_CONF}"
mv "${STATIC_CONF}.tmp" "${STATIC_CONF}"

caddy validate --config /etc/caddy/Caddyfile >/dev/null
systemctl reload caddy
echo "==> Caddy now proxying ${STORE} → 127.0.0.1:${TARGET_PORT}"

#!/usr/bin/env bash
set -euo pipefail

# Safely switches Caddy active upstream between blue (3001) and green (3002)
# Only requires passwordless sudo for this single script (limited deploy rights).

TARGET_PORT="${1:-}"
if [[ "$TARGET_PORT" != "3001" && "$TARGET_PORT" != "3002" ]]; then
  echo "Usage: $0 <3001|3002>" >&2
  exit 1
fi

APP_CONF="/etc/caddy/totvogue-app-proxy.caddy"
STATIC_CONF="/etc/caddy/totvogue-static-proxy.caddy"

cat > "${APP_CONF}.tmp" <<EOF
reverse_proxy 127.0.0.1:${TARGET_PORT} {
	header_up Host {host}
	header_up X-Real-IP {remote_host}
}
EOF

cat > "${STATIC_CONF}.tmp" <<EOF
reverse_proxy 127.0.0.1:${TARGET_PORT} {
	@notFound status 404
	handle_response @notFound {
		root * /opt/totvogue/static-archive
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

caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
echo "Switched Caddy active upstream to 127.0.0.1:${TARGET_PORT} cleanly."

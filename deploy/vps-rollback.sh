#!/usr/bin/env bash
set -euo pipefail

# One-click rollback to previous image or an explicit commit image tag.
# Usage: /opt/totvogue/vps-rollback.sh [image:tag] [smoke_host]

APP_DIR="/opt/totvogue"
TARGET_IMAGE="${1:-}"
SMOKE_HOST="${2:-https://vps.totvogue.pk}"

if [[ -z "$TARGET_IMAGE" ]]; then
  if [[ ! -f "${APP_DIR}/previous_image" ]]; then
    echo "No previous_image recorded for rollback." >&2
    exit 1
  fi
  TARGET_IMAGE="$(cat "${APP_DIR}/previous_image" | tr -d '[:space:]')"
fi

echo "==> Rolling back to ${TARGET_IMAGE}..."
exec "${APP_DIR}/vps-deploy.sh" "$TARGET_IMAGE" "$SMOKE_HOST"

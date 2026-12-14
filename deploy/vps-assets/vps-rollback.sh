#!/usr/bin/env bash
# One-click rollback to the previous image (or an explicit image tag).
# Store-agnostic: reads /opt/<store>/store.conf.
#
# Usage: /opt/<store>/vps-rollback.sh [image:tag] [smoke_host]
set -euo pipefail

CONF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "${CONF_DIR}/store.conf"

TARGET_IMAGE="${1:-}"
SMOKE_HOST="${2:-https://${STAGING_HOST}}"

if [[ -z "$TARGET_IMAGE" ]]; then
  if [[ ! -f "${APP_DIR}/previous_image" ]]; then
    echo "No previous_image recorded for rollback." >&2
    exit 1
  fi
  TARGET_IMAGE="$(tr -d '[:space:]' < "${APP_DIR}/previous_image")"
fi

echo "==> Rolling back ${STORE} to ${TARGET_IMAGE}"
exec "${APP_DIR}/vps-deploy.sh" "$TARGET_IMAGE" "$SMOKE_HOST"

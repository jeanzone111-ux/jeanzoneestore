#!/usr/bin/env bash
set -euo pipefail

# Daily logical backup of the store database (pg_dump) to the VPS disk.
# Works with any Postgres connection string (Supabase pooler/direct or a
# future self-hosted Postgres on this VPS). Runs pg_dump inside the official
# postgres client image so no host packages are needed.
#
# Install: cron.d entry calling this script daily. Retention: 7 daily dumps.
# Restore:  gunzip -c <dump>.sql.gz | docker run -i --rm --network host \
#             -e PGURL="$DATABASE_URL" postgres:17-alpine psql "$PGURL"

APP_DIR="/opt/totvogue"
ENV_FILE="${APP_DIR}/.env"
BACKUP_DIR="${APP_DIR}/backups/db"
LOG_FILE="/var/log/totvogue-backup.log"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-7}"
PG_IMAGE="${PG_DUMP_IMAGE:-postgres:17-alpine}"

log() {
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] $*" >> "$LOG_FILE"
}

DBURL="$(grep -E '^DIRECT_URL=' "$ENV_FILE" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)"
if [[ -z "$DBURL" ]]; then
  DBURL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d "'" || true)"
fi
if [[ -z "$DBURL" ]]; then
  log "ERROR: no DIRECT_URL/DATABASE_URL in ${ENV_FILE}"
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u '+%Y%m%d-%H%M%S')"
OUT="${BACKUP_DIR}/db-${STAMP}.sql.gz"
TMP="${OUT}.part"

# Stream pg_dump straight into gzip — never leaves an uncompressed copy on disk.
if docker run --rm --network host \
  -e PGURL="$DBURL" \
  "$PG_IMAGE" sh -c 'pg_dump --no-owner --no-privileges --schema=public --schema=auth "$PGURL" | gzip -1' > "$TMP" 2>>"$LOG_FILE"; then
  # Sanity check: a valid gzip stream must decompress and contain a SQL dump.
  # (pipefail is disabled for this check: grep -q closes the pipe early and
  # would otherwise make gzip exit 141 on SIGPIPE.)
  if gzip -t "$TMP" 2>/dev/null && (set +o pipefail; gzip -dc "$TMP" 2>/dev/null | grep -q "PostgreSQL database dump"); then
    mv "$TMP" "$OUT"
    log "OK: backup ${OUT} ($(du -h "$OUT" | awk '{print $1}'))"
  else
    rm -f "$TMP"
    log "ERROR: backup verification failed — dump invalid, removed"
    exit 1
  fi
else
  rm -f "$TMP"
  log "ERROR: pg_dump failed"
  exit 1
fi

# Retention: keep the newest $KEEP_DAYS dumps.
ls -1t "${BACKUP_DIR}"/db-*.sql.gz 2>/dev/null | tail -n +$((KEEP_DAYS + 1)) | while read -r old; do
  rm -f "$old"
  log "Pruned old backup ${old}"
done

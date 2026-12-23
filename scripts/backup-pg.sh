#!/usr/bin/env bash
# Postgres off-host backup for hosts without Supabase.
# Usage: DATABASE_URL=postgres://... ./scripts/backup-pg.sh [dest-dir]
# Writes a timestamped .sql.gz + a manifest (sha256) into the dest dir
# (default ./backups). Restore with: gunzip -c <file>.sql.gz | psql "$DATABASE_URL"
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
DEST="${1:-./backups}"
mkdir -p "$DEST"
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
OUT="$DEST/alaya-$STAMP.sql.gz"
pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip > "$OUT"
printf '%s  %s\n' "$(sha256sum "$OUT" | awk '{print $1}')" "$(basename "$OUT")" > "$DEST/alaya-$STAMP.manifest"
echo "wrote $OUT"

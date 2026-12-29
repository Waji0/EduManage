#!/usr/bin/env bash
# EduManage — Automated PostgreSQL Backup Script (Linux / Railway / Render Cron)
# Requires DATABASE_URL in environment.
set -euo pipefail

OUT_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$OUT_DIR"

TIMESTAMP="$(date -u +%Y%m%d-%H%M%S)"
DUMP_FILE="${OUT_DIR}/edumanage-${TIMESTAMP}.dump"

echo "[EduManage Backup] Dumping database to ${DUMP_FILE}..."
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl -f "$DUMP_FILE"
sha256sum "$DUMP_FILE" > "${DUMP_FILE}.sha256"

# Retain last 14 daily backups locally
find "$OUT_DIR" -name "edumanage-*.dump*" -mtime +14 -delete || true
echo "[EduManage Backup] Completed successfully."

#!/usr/bin/env bash
set -euo pipefail

# Consistent online SQLite backup using Python's sqlite3 backup API.
# Intended to run as root or the `sba` service user from a cron job or systemd timer.

DB_PATH="${SQLITE_PATH:-/var/lib/smart-bill-analyzer/bills.sqlite}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/smart-bill-analyzer}"
KEEP_DAYS="${KEEP_DAYS:-14}"

if [[ ! -f "$DB_PATH" ]]; then
  echo "SQLite database not found: $DB_PATH" >&2
  exit 1
fi

umask 077
mkdir -p "$BACKUP_DIR"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp_file="$BACKUP_DIR/.bills-${timestamp}.sqlite.tmp"
dest_file="$BACKUP_DIR/bills-${timestamp}.sqlite"

trap 'rm -f "$tmp_file"' EXIT

python3 - "$DB_PATH" "$tmp_file" <<'PY'
import contextlib
import pathlib
import sqlite3
import sys

src_uri = pathlib.Path(sys.argv[1]).resolve().as_uri() + "?mode=ro"
dst_path = sys.argv[2]
with contextlib.closing(sqlite3.connect(src_uri, uri=True)) as src:
    with contextlib.closing(sqlite3.connect(dst_path)) as dst:
        src.backup(dst)
        check = dst.execute("PRAGMA integrity_check").fetchone()
        if not check or check[0] != "ok":
            raise SystemExit(f"Backup integrity check failed: {check}")
PY

chmod 600 "$tmp_file"
mv "$tmp_file" "$dest_file"

# Prune old local backups; still copy backups off-host for disaster recovery.
if [[ "$KEEP_DAYS" =~ ^[0-9]+$ ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'bills-*.sqlite' -mtime "+${KEEP_DAYS}" -delete
fi

echo "Verified SQLite backup written to $dest_file"

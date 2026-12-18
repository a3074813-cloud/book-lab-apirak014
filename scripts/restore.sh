#!/usr/bin/env bash
# Restore a dump created by scripts/backup.sh.
# WARNING: this overwrites current data. Run only with explicit approval and a verified backup.
# Usage: ./scripts/restore.sh backups/booklab-YYYYMMDD-HHMMSS.sql
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -lt 1 ] || [ ! -s "$1" ]; then
  echo "Usage: ./scripts/restore.sh <backup-file.sql>" >&2
  exit 1
fi

file="$1"
read -r -p "This will overwrite the ${file} data in the database. Type RESTORE to continue: " confirm
if [ "${confirm}" != "RESTORE" ]; then
  echo "Aborted."
  exit 1
fi

docker compose exec -T database sh -c \
  'exec mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$MARIADB_DATABASE"' < "${file}"
echo "Restore finished from ${file}"

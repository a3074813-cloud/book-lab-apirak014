#!/usr/bin/env bash
# Create a consistent MariaDB dump inside the running database container.
# Usage: ./scripts/backup.sh
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p backups
stamp="$(date +%Y%m%d-%H%M%S)"
out="backups/booklab-${stamp}.sql"

docker compose exec -T database sh -c \
  'exec mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --single-transaction --routines --triggers "$MARIADB_DATABASE"' \
  > "${out}"

if [ ! -s "${out}" ]; then
  echo "Backup failed: ${out} is empty" >&2
  rm -f "${out}"
  exit 1
fi
echo "Backup written to ${out}"

#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
TIER="${1:-daily}"
case "$TIER" in daily|weekly|monthly) ;; *) echo 'Uso: backup.sh [daily|weekly|monthly]' >&2; exit 2 ;; esac
mkdir -p ./backups
sudo chown 10001:10001 ./backups
chmod 700 ./backups
docker compose --env-file .env.production -f compose.production.yaml run --rm --no-deps api-1 \
  node scripts/db/backup.mjs "--tier=$TIER" --out-dir=/app/backups

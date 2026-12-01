#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
docker compose --env-file .env.production -f compose.production.yaml run --rm --no-deps api-1 \
  node scripts/db/migrate-all.mjs --env=production --provision-roles
#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
[[ -f .env.production ]] || { echo 'Falta .env.production.' >&2; exit 1; }
docker compose --env-file .env.production -f compose.production.yaml run --rm --no-deps api-1 \
  node scripts/db/bootstrap-platform-admin.mjs
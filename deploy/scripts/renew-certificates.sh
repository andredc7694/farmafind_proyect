#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
certbot renew --quiet \
  --config-dir "$ROOT/deploy/certbot/conf" --work-dir "$ROOT/deploy/certbot/work" --logs-dir "$ROOT/deploy/certbot/logs" \
  --deploy-hook "docker compose --env-file .env.production -f compose.production.yaml restart nginx" "$@"

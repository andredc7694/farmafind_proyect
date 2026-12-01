#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
[[ -f .env.production ]] || { echo 'Falta .env.production; crealo desde deploy/.env.production.example.' >&2; exit 1; }
CERTBOT_EMAIL="${CERTBOT_EMAIL:-$(sed -n 's/^CERTBOT_EMAIL=//p' .env.production | head -n 1)}"
: "${CERTBOT_EMAIL:?Define CERTBOT_EMAIL en .env.production}"
for host in farmafind.click www.farmafind.click api.farmafind.click; do
  getent ahostsv4 "$host" >/dev/null || { echo "DNS sin resolver para $host" >&2; exit 1; }
done
docker compose --env-file .env.production -f compose.production.yaml build nginx
docker compose --env-file .env.production -f compose.production.yaml up -d --no-deps nginx
mkdir -p "$ROOT/deploy/certbot/conf" "$ROOT/deploy/certbot/work" "$ROOT/deploy/certbot/logs" "$ROOT/deploy/certbot/www"
certbot certonly --non-interactive --agree-tos --email "$CERTBOT_EMAIL" --webroot \
  --config-dir "$ROOT/deploy/certbot/conf" --work-dir "$ROOT/deploy/certbot/work" --logs-dir "$ROOT/deploy/certbot/logs" \
  --webroot-path "$ROOT/deploy/certbot/www" \
  -d farmafind.click -d www.farmafind.click -d api.farmafind.click
docker compose --env-file .env.production -f compose.production.yaml up -d --no-deps --force-recreate nginx
printf 'Certificado emitido y nginx reiniciado. Programa certbot renew con deploy-hook para renovar.\n'

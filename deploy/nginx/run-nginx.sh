#!/bin/sh
set -eu
if [ -n "${NGINX_CONFIG:-}" ]; then
  selected="/opt/farmafind-nginx/${NGINX_CONFIG}"
elif [ -s /etc/letsencrypt/live/farmafind.click/fullchain.pem ] && [ -s /etc/letsencrypt/live/farmafind.click/privkey.pem ]; then
  selected="/opt/farmafind-nginx/production.conf"
else
  selected="/opt/farmafind-nginx/bootstrap-http.conf"
fi
[ -r "$selected" ] || { echo "nginx config is missing" >&2; exit 1; }
cp "$selected" /etc/nginx/conf.d/default.conf
nginx -t
exec nginx -g 'daemon off;'

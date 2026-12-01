#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
if [[ $EUID -ne 0 ]]; then echo 'Ejecuta con sudo.' >&2; exit 1; fi
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl git docker.io docker-compose-v2 certbot
systemctl enable --now docker
install -m 0644 "$ROOT/deploy/systemd/farmafind-certbot-renew.service" /etc/systemd/system/farmafind-certbot-renew.service
install -m 0644 "$ROOT/deploy/systemd/farmafind-certbot-renew.timer" /etc/systemd/system/farmafind-certbot-renew.timer
systemctl daemon-reload
systemctl enable --now farmafind-certbot-renew.timer
if ! swapon --show=NAME --noheadings | grep -qx '/swapfile'; then
  if [[ ! -e /swapfile ]]; then fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile; fi
  swapon /swapfile
fi
grep -qE '^/swapfile[[:space:]]' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
printf 'Docker, Compose, Certbot y 2 GB de swap estan listos.\n'

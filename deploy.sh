#!/usr/bin/env bash
# Deploy elf worker: ./deploy.sh aldo|usful
set -euo pipefail
cd "$(dirname "$0")"
set -a; [ -f .env ] && . <(tr -d "\r" < .env); set +a
case "${1:-}" in
  aldo) export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN_ALDO:?missing}" CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID_ALDO:?missing}";;
  usful) export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN_USFUL:?missing}" CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID_USFUL:?missing}";;
  *) echo 'usage: ./deploy.sh aldo|usful' >&2; exit 1;;
esac
[ -n "${API_KEY:-}" ] && printf %s "$API_KEY" | npx -y wrangler secret put API_KEY --name elf
npx -y wrangler deploy

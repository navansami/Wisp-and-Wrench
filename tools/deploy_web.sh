#!/usr/bin/env bash
# Build-check locally, then deploy web/ to Vercel (Vercel runs the Vite build).
#   tools/deploy_web.sh          -> production
#   tools/deploy_web.sh preview  -> preview URL
set -euo pipefail
cd "$(dirname "$0")/../web"
npm run build
[ -d .vercel ] || npx --yes vercel@latest link --yes --project wisp-and-wrench
if [ "${1:-}" = "preview" ]; then
  npx --yes vercel@latest deploy --yes
else
  npx --yes vercel@latest deploy --prod --yes
fi

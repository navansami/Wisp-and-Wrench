#!/usr/bin/env bash
# Export the web build and deploy it to Vercel.
#   tools/deploy_web.sh          -> production deploy
#   tools/deploy_web.sh preview  -> preview deploy
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GODOT="${GODOT:-/c/Users/darrk/Tools/godot/Godot_v4.7.2-stable_win64_console.exe}"
OUT="$ROOT/build/web"

mkdir -p "$OUT"
(cd "$ROOT/game" && "$GODOT" --headless --export-release "Web")

cat > "$OUT/vercel.json" <<'JSON'
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Cross-Origin-Opener-Policy", "value": "same-origin" },
        { "key": "Cross-Origin-Embedder-Policy", "value": "require-corp" }
      ]
    },
    {
      "source": "/index.(wasm|pck)",
      "headers": [{ "key": "Cache-Control", "value": "public, max-age=3600, must-revalidate" }]
    }
  ]
}
JSON

cd "$OUT"
[ -d .vercel ] || npx --yes vercel@latest link --yes --project wisp-and-wrench
if [ "${1:-}" = "preview" ]; then
  npx --yes vercel@latest deploy --yes
else
  npx --yes vercel@latest deploy --prod --yes
fi

#!/bin/sh
set -eu
if [ "$#" -ne 2 ]; then
  echo 'usage: sh android/build.sh 180.apk 183.apk (unsigned, see docs/BUILD.zh.md)' >&2
  exit 2
fi
base=$(realpath "$1")
release=$(realpath "$2")
cd "$(dirname "$0")/.."
test ! -e out/repro183 && test ! -e out/web183 || exit 2
export PUPPETEER_SKIP_DOWNLOAD=1 PYTHONDONTWRITEBYTECODE=1
python3 scripts/sync-dev-docs.py --check
python3 scripts/release183.py restore "$base" "$release"
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=false --config.package-import-method=copy
pnpm --filter '@gi-tcg/standalone^...' build
for tier in 83 105 120; do
  GITCG_COMPAT=$tier pnpm --filter @gi-tcg/standalone exec vite build --outDir "../../out/web183/raw$tier"
  node packages/standalone/scripts/board-layers.cjs "out/web183/raw$tier" "out/web183/tier$tier" "$tier"
done
python3 scripts/release183.py assemble "$base" "$release"

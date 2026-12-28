#!/bin/sh
# Requires a pristine checkout and licensed release input. Never signs or deletes.
set -eu
if [ "$#" -ne 1 ]; then
  echo 'usage: sh release180/reproduce.sh /path/to/gitcg-tool-0.11.180-7.3.0.apk' >&2
  exit 2
fi
apk=$(realpath "$1")
cd "$(dirname "$0")/.."
export PUPPETEER_SKIP_DOWNLOAD=1 PYTHONDONTWRITEBYTECODE=1
export WEB180=${WEB180:-out/web180}
if [ -e "$WEB180" ] || [ -e out/repro180 ]; then
  echo 'Use a fresh checkout; refusing to overwrite previous output.' >&2
  exit 2
fi
python3 release180/rebuild.py restore "$apk"
pnpm install --frozen-lockfile --ignore-scripts --config.engine-strict=false --config.package-import-method=copy
pnpm --filter '@gi-tcg/standalone...' build
node release180/web.mjs
python3 release180/rebuild.py assemble "$apk"

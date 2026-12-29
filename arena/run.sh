#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ ${1:-main} == accept ]]; then
  shift
  exec python3 -B arena/accept.py "$@"
fi
if [[ ${1:-main} == report ]]; then
  shift
  exec node arena/report.mjs "$@"
fi
deps=${AI_DEPS:-$PWD}
q=$deps/packages
export NODE_PATH=$q/core/node_modules:$q/typings/node_modules:$q/utils/node_modules
aliases=()
export ARENA_ENTRY=${1:-main}
if [[ ${1:-main} == compare ]]; then
  [[ $# == 3 ]] || { echo 'usage: bash arena/run.sh compare 180 current' >&2; exit 2; }
  [[ -z ${ARENA_BASELINE:-} ]] || { echo 'compare requires the probe pool' >&2; exit 2; }
  for arm in A B; do
    case "$2" in
      current) root=$PWD ;;
      180) root=${AI_BASE_180:?set AI_BASE_180 to the v0.11.180 checkout} ;;
      r[4-9][0-9]|r[1-9][0-9][0-9]) root=${AI_HISTORY:?set AI_HISTORY}/"$2" ;;
      *) echo 'unknown policy version' >&2; exit 2 ;;
    esac
    src=$(realpath -e "$root/packages/ai/src")
    [[ -f $src/player.ts ]] || exit 2
    aliases+=("--alias:arena-arm-$arm=$src/player.ts")
    export "ARM_$arm=$2" "SRC_$arm=$src"
    if [[ $arm == A ]]; then set -- compare "$3"; fi
  done
fi
"$deps/node_modules/.pnpm/esbuild@0.25.12/node_modules/esbuild/bin/esbuild" \
  "arena/${1:-main}.mjs" --bundle --platform=node --format=esm --log-level=error \
  "${aliases[@]}" \
  --alias:@gi-tcg/ai="$PWD/packages/ai/src/index.ts" \
  --alias:@gi-tcg/core="$PWD/packages/core/src" \
  --alias:@gi-tcg/utils="$PWD/packages/utils/dist" \
  --alias:@gi-tcg/typings="$PWD/packages/typings/dist" \
  --alias:@gi-tcg/data="$PWD/packages/data/dist" \
  | node --input-type=module

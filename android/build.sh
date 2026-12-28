#!/bin/sh
# The v180 shell requires a complete multi-tier payload and WebP index.
set -eu
if [ "$#" -ne 1 ]; then
  echo 'usage: sh android/build.sh /path/to/180.apk (unsigned, see docs/BUILD.zh.md)' >&2
  exit 2
fi
exec sh "$(dirname "$0")/../release180/reproduce.sh" "$(realpath "$1")"

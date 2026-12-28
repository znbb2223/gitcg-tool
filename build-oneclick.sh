#!/bin/sh
# Production 180 has tiered assets and an image dictionary. A plain dist is incomplete.
set -eu
cd_dir=$(dirname "$0")
case "${1:-}" in
  --from-apk) [ "$#" -eq 2 ] || exit 2; exec sh "$cd_dir/release180/reproduce.sh" "$2" ;;
  --check) for c in python3 node pnpm java javac aapt zipalign apksigner; do command -v "$c"; done
    test -x "${BUILD_TOOLS:-/opt/android/bt/android-14}/d8"
    test -f "${ANDROID_SDK:-/usr/lib/android-sdk}/platforms/android-${ANDROID_PLATFORM:-23}/android.jar" ;;
  *) echo 'Usage: sh build-oneclick.sh --check | --from-apk /path/to/180.apk (unsigned). See docs/BUILD.zh.md.' >&2; exit 2 ;;
esac

#!/bin/sh
# Needs only Node 18+. Copies siteCopy.js to a temp dir as .mjs and runs the copy tests in both modes.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; TMP="$(mktemp -d)"
cp "$HERE/../otc/lib/siteCopy.js" "$TMP/siteCopy.mjs"; cp "$HERE/copy.test.mjs" "$TMP/copy.test.mjs"
(cd "$TMP" && node copy.test.mjs); rm -rf "$TMP"

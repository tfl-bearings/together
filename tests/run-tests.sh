#!/bin/sh
# Runs all unit tests. Needs only Node 18+ (no npm install). The app's lib files are
# plain ESM with a .js extension, so they are copied to a temp dir as .mjs first.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; LIB="$HERE/../otc/lib"; TMP="$(mktemp -d)"
cp "$LIB/chartDrawings.js" "$TMP/chartDrawings.mjs"
cp "$LIB/metalsSource.js"  "$TMP/metalsSource.mjs"
sed "s#'./chartDrawings'#'./chartDrawings.mjs'#" "$LIB/chartRender.js"  > "$TMP/chartRender.mjs"
sed "s#'./metalsSource'#'./metalsSource.mjs'#"   "$LIB/chartSources.js" > "$TMP/chartSources.mjs"
sed "s#'./metalsSource'#'./metalsSource.mjs'#"   "$LIB/prices.js"       > "$TMP/prices.mjs"
cp "$HERE/chart-drawings.test.mjs" "$TMP/drawings.mjs"
cp "$HERE/chart-render.test.mjs"   "$TMP/render.mjs"
cp "$HERE/metals.test.mjs"         "$TMP/metals.mjs"
cd "$TMP"
sed -i "s#'./chartDrawings.mjs'#'./chartDrawings.mjs'#" drawings.mjs
echo "== drawing maths ==";   node drawings.mjs | tail -1
echo "== canvas renderer =="; node render.mjs   | tail -1
echo "== metals + fail-closed pricing =="; node metals.mjs 2>&1 | grep -v '^\[prices\]' | tail -1
rm -rf "$TMP"

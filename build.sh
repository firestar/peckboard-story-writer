#!/usr/bin/env bash
# Build the Peckboard story-writer plugin to a WebAssembly component
# (peckboard:plugin@1.0.0) with the plugin SDK's `peck-plugin-build`:
# esbuild.mjs generates the page bundle, the lessons constant and
# manifest.json, then peck-plugin-build bundles src/index.ts, componentizes it
# (QuickJS) and packs it with the manifest.
#
# Output: dist/story-writer.wasm
#
# Requires Node/npm and `peck-plugin` from the SDK's tag
# (plugin-sdk-v1.0.0): $PECK_PLUGIN, else .tooling/bin/peck-plugin, else PATH.
# Install it with:
#   cargo install --locked --git https://github.com/PeckBoard/peckboard \
#     --tag plugin-sdk-v1.0.0 peckboard-plugin-tool --root .tooling
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "${PECK_PLUGIN:-}" ] && [ -x .tooling/bin/peck-plugin ]; then
  export PECK_PLUGIN="$PWD/.tooling/bin/peck-plugin"
fi

if [ ! -d node_modules ]; then
  echo "Installing npm dependencies..."
  npm ci
fi

npm run build

WASM="dist/story-writer.wasm"
"${PECK_PLUGIN:-peck-plugin}" check "$WASM"
echo "Built: $WASM"
ls -lh "$WASM"

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for component in backend frontend; do
    (cd "$component" && npm ci --include=dev --no-audit --no-fund && npm run build)
done

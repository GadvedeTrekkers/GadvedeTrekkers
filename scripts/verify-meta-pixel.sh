#!/usr/bin/env bash
# Build a production preview with the public Pixel ID and verify events locally.
# Does not push, deploy, or POST to the live API.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export VITE_META_PIXEL_ID="${VITE_META_PIXEL_ID:-1817261619392837}"
export VITE_API_BASE_URL="${VITE_API_BASE_URL:-http://127.0.0.1:4199}"
export META_PIXEL_BASE_URL="${META_PIXEL_BASE_URL:-http://127.0.0.1:4177}"
export META_PIXEL_LOG_DIR="${META_PIXEL_LOG_DIR:-/workspace/gadvede-notes/meta-pixel}"
export META_PIXEL_VERIFY=1
PORT="${META_PIXEL_PORT:-4177}"

mkdir -p "$META_PIXEL_LOG_DIR"

# Custom mode so Vite does not load .env.production. IDs come only from this environment.
npx vite build --mode pixelpreview

npx vite preview --host 127.0.0.1 --port "$PORT" --strictPort --mode pixelpreview >"$META_PIXEL_LOG_DIR/preview.log" 2>&1 &
PREVIEW_PID=$!
cleanup() { kill "$PREVIEW_PID" 2>/dev/null || true; }
trap cleanup EXIT

for i in $(seq 1 60); do
  if curl -sf -o /dev/null "$META_PIXEL_BASE_URL"; then
    break
  fi
  if ! kill -0 "$PREVIEW_PID" 2>/dev/null; then
    echo "Preview server exited early:" >&2
    cat "$META_PIXEL_LOG_DIR/preview.log" >&2
    exit 1
  fi
  sleep 0.5
done

npx playwright test --config=playwright.meta-pixel.config.js

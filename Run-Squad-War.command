#!/usr/bin/env bash

# =============================================================================
# File: Run-Squad-War.command
# Purpose: Executable automation shell script (Run-Squad-War.command) for build, setup, or deployment.
# Defines keys including: PORT, URL.
# Contains environment/build/CI/deployment configuration rules without secrets.
# Part of the Squad War Next.js + Supabase + Cloudflare Worker stack.
# Update carefully and run project verification checks after editing.
# =============================================================================

set -euo pipefail

cd "$(dirname "$0")"

echo "========================================"
echo "  Squad War (ArenaX) - Local Launcher"
echo "========================================"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: Node.js and npm are required. Install Node.js from https://nodejs.org/"
  read -r -p "Press Enter to exit..."
  exit 1
fi

if [ ! -f ".env.local" ] && [ -f ".env.example" ]; then
  echo "Creating .env.local from .env.example..."
  cp .env.example .env.local
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies (first run)..."
  npm install --legacy-peer-deps
fi

PORT=3000
while lsof -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; do
  PORT=$((PORT + 1))
done

URL="http://localhost:${PORT}"
echo ""
echo "Starting Squad War at: ${URL}"
echo "Press Ctrl+C in this window to stop the server."
echo ""

(sleep 3 && open "$URL") >/dev/null 2>&1 &

exec npx next dev -p "$PORT"

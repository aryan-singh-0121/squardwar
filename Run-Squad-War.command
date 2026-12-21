#!/usr/bin/env bash

# =============================================================================
# File: Run-Squad-War.command
# Kya Kam Hai (Job): macOS double-click local dev launcher checking Node, copying .env.example & opening browser.
# Features Controlled: Auto-installs missing node_modules, picks free port 3000+ & boots npx next dev.
# Keeps deployment, automation, CI/CD, and repo hygiene reproducible & secret-free.
# Integrated into Squad War npm scripts, GitHub Actions, Docker & Vercel workflows.
# Modify carefully and run verification before pushing to main.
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

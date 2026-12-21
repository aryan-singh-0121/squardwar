#!/usr/bin/env bash

# =============================================================================
# File: scripts/deploy-oracle.sh
# Kya Kam Hai (Job): Rsync + SSH Docker deployment automation targeting Oracle Cloud Ubuntu VPS hosting.
# Features Controlled: Syncs repo cleanly over SSH, rebuilds Docker compose container & restarts production web service.
# Keeps deployment, automation, CI/CD, and repo hygiene reproducible & secret-free.
# Integrated into Squad War npm scripts, GitHub Actions, Docker & Vercel workflows.
# Modify carefully and run verification before pushing to main.
# =============================================================================

set -euo pipefail

# One-command updater from your Mac to Oracle Cloud VM:
# Usage:
#   ORACLE_HOST=129.x.x.x ORACLE_USER=ubuntu ORACLE_KEY=~/.ssh/oracle.key ./scripts/deploy-oracle.sh

cd "$(dirname "$0")/.."

ORACLE_HOST="${ORACLE_HOST:-}"
ORACLE_USER="${ORACLE_USER:-ubuntu}"
ORACLE_KEY="${ORACLE_KEY:-$HOME/.ssh/id_ed25519}"
ORACLE_DIR="${ORACLE_DIR:-/opt/squad-war}"

if [ -z "$ORACLE_HOST" ]; then
  echo "ERROR: Set ORACLE_HOST=<your-oracle-vm-public-ip> before running."
  echo "Example: ORACLE_HOST=129.154.xx.xx ORACLE_USER=ubuntu ORACLE_KEY=~/.ssh/oracle.key ./scripts/deploy-oracle.sh"
  exit 1
fi

echo "1/4 Running local typecheck & unit tests..."
npm run typecheck
npm run test

echo "2/4 Syncing Squad War source to $ORACLE_USER@$ORACLE_HOST:$ORACLE_DIR..."
rsync -avz --delete \
  -e "ssh -i $ORACLE_KEY -o StrictHostKeyChecking=accept-new" \
  --exclude '.git' \
  --exclude '.next' \
  --exclude 'node_modules' \
  --exclude '.env' \
  --exclude '.env.local' \
  --exclude '*.zip' \
  --exclude '.agents' \
  ./ "$ORACLE_USER@$ORACLE_HOST:$ORACLE_DIR/"

echo "3/4 Rebuilding and restarting Docker service on Oracle VM..."
ssh -i "$ORACLE_KEY" "$ORACLE_USER@$ORACLE_HOST" bash -s <<REMOTE
set -euo pipefail
cd "$ORACLE_DIR"
if [ ! -f .env.production ]; then
  echo "ERROR: $ORACLE_DIR/.env.production not found on Oracle VM! Create it first (never copy insecure defaults)."
  exit 1
fi
docker compose --env-file .env.production up -d --build --remove-orphans
docker image prune -f
REMOTE

echo "4/4 Checking Oracle server health..."
curl -fsS --max-time 8 "http://$ORACLE_HOST/api/v1/freefire/player?uid=123456" >/dev/null \
  && echo "Squad War is LIVE on Oracle ($ORACLE_HOST)!" \
  || echo "Deployed! Check Nginx/OCI Security List ports 80/443 if external HTTP timed out."

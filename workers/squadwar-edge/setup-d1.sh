#!/usr/bin/env bash

# =============================================================================
# File: workers/squadwar-edge/setup-d1.sh
# Kya Kam Hai (Job): Cloudflare Edge setup script provisioning D1 schema tables and deploying squadwar-edge Worker.
# Features Controlled: Checks Wrangler auth, executes workers/squadwar-edge/d1/schema.sql remotely & deploys Edge Worker.
# Keeps deployment, automation, CI/CD, and repo hygiene reproducible & secret-free.
# Integrated into Squad War npm scripts, GitHub Actions, Docker & Vercel workflows.
# Modify carefully and run verification before pushing to main.
# =============================================================================

set -euo pipefail

cd "$(dirname "$0")"

echo "1/4 Checking Cloudflare Wrangler authentication..."
npx wrangler whoami

echo "2/4 Applying Cloudflare D1 schema (rate limits, cache, security events, temp sessions)..."
npx wrangler d1 execute squadwar-edge-db --remote --file=d1/schema.sql

echo "3/4 Deploying Squad War Edge Worker..."
npx wrangler deploy

echo "4/4 Done! Remember to set EDGE_API_SECRET & CRON_SECRET on the Worker and add CLOUDFLARE_EDGE_WORKER_URL + CLOUDFLARE_EDGE_API_SECRET in Vercel."

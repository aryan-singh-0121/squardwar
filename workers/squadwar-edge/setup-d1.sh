#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "1/4 Checking Cloudflare Wrangler authentication..."
npx wrangler whoami

echo "2/4 Applying Cloudflare D1 schema (rate limits, cache, security events, temp sessions)..."
npx wrangler d1 execute squadwar-edge-db --remote --file=d1/schema.sql

echo "3/4 Deploying Squad War Edge Worker..."
npx wrangler deploy

echo "4/4 Done! Remember to set EDGE_API_SECRET & CRON_SECRET on the Worker and add CLOUDFLARE_EDGE_WORKER_URL + CLOUDFLARE_EDGE_API_SECRET in Vercel."

#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "1/4 Verifying .env.local is ignored by Git..."
if git ls-files --error-unmatch .env.local >/dev/null 2>&1; then
  echo "ERROR: .env.local is tracked in Git! Aborting deploy."
  exit 1
fi

echo "2/4 Running ESLint, TypeScript & Unit Tests..."
npm run lint -- --quiet
npm run typecheck
npm run test

echo "3/4 Committing any local edits cleanly..."
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "chore: update Squad War ($(date '+%Y-%m-%d %H:%M'))"
fi

echo "4/4 Deploying update live..."
if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
fi

if [ -f ".vercel/project.json" ]; then
  npx --yes vercel deploy --prod --yes
  echo "Live production deployment updated on Vercel!"
else
  echo "Git commit saved locally. Connect GitHub (`gh repo create`) or run `npx vercel --prod` once to deploy."
fi

#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "1/4 Verifying .env.local is ignored by Git..."
if git ls-files --error-unmatch .env.local >/dev/null 2>&1; then
  echo "ERROR: .env.local is tracked in Git! Aborting deploy."
  exit 1
fi

echo "2/4 Running TypeScript & Unit Tests..."
npm run typecheck
npm run test

echo "3/4 Committing any local edits cleanly..."
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "chore: update Squad War ($(date '+%Y-%m-%d %H:%M'))"
fi

echo "4/4 Deploying update..."
if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
  echo "Pushed to GitHub -> connected Vercel/hosting will auto-rebuild & deploy live!"
elif [ -d ".vercel" ] || npx --yes vercel whoami >/dev/null 2>&1; then
  npx --yes vercel --prod
else
  echo "Git commit saved locally. Connect GitHub (`gh repo create`) or run `npx vercel --prod` once to enable 1-command auto-updates."
fi

#!/usr/bin/env bash

# =============================================================================
# File: scripts/deploy-live.sh
# Purpose: Executable automation shell script (deploy-live.sh) for build, setup, or deployment.
# Operations: Vercel production deploy, Next.js production build, Vitest verification.
# Contains environment/build/CI/deployment configuration rules without secrets.
# Part of the Squad War Next.js + Supabase + Cloudflare Worker stack.
# Update carefully and run project verification checks after editing.
# =============================================================================

set -euo pipefail

cd "$(dirname "$0")/.."

echo "1/5 Verifying .env.local is ignored by Git..."
if git ls-files --error-unmatch .env.local >/dev/null 2>&1; then
  echo "ERROR: .env.local is tracked in Git! Aborting deploy."
  exit 1
fi

echo "2/5 Running ESLint, TypeScript & Unit Tests..."
npm run lint -- --quiet
npm run typecheck
npm run test

echo "3/5 Building production bundle cleanly..."
npm run build

echo "4/5 Committing & pushing changes..."
COMMIT_MSG="${1:-chore: update Squad War ($(date '+%Y-%m-%d %H:%M'))}"
if [ -n "$(git status --porcelain)" ]; then
  git add -A
  git commit -m "$COMMIT_MSG"
fi

if git remote get-url origin >/dev/null 2>&1; then
  git push -u origin main
fi

echo "5/5 Deploying & verifying live production endpoints..."
if [ -f ".vercel/project.json" ]; then
  npx --yes vercel deploy --prod --yes
  python3 - <<'PY'
import sys, time, urllib.request
checks = [
    ("https://squad-war-wheat.vercel.app/en/login", None),
    ("https://squad-war-wheat.vercel.app/en", "ax_browse=1"),
    ("https://squad-war-wheat.vercel.app/en/tournaments", "ax_browse=1"),
    ("https://squad-war-wheat.vercel.app/en/winners", None),
    ("https://squad-war-wheat.vercel.app/api/v1/tournaments", None),
    ("https://squardwar.vercel.app/en", "ax_browse=1"),
]
failed = False
for url, cookie in checks:
    t0 = time.perf_counter()
    req = urllib.request.Request(url, headers={"Cookie": cookie} if cookie else {})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            _ = resp.read()
            ms = (time.perf_counter() - t0) * 1000
            print(f"SMOKE OK   {resp.status} {ms:6.1f}ms  {url}")
            if resp.status != 200:
                failed = True
    except Exception as exc:
        print(f"SMOKE FAIL {url} -> {exc}")
        failed = True
sys.exit(1 if failed else 0)
PY
  echo "Live production deployment updated & verified on Vercel!"
else
  echo "Git commit saved locally. Connect GitHub or run npx vercel --prod to deploy."
fi

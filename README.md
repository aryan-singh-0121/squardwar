# Squad War — Free Fire Custom Tournament Arena (India)

> **Pick a seat, lock your Free Fire UID, unlock Room Credentials, and win withdrawable A Tokens.**

Squad War is an installable bilingual (**English & Hindi**) Progressive Web App (PWA), Next.js App Router platform, and Android WebView wrapper built for competitive Free Fire custom tournaments across **1v1 Lone Wolf**, **Solo BR**, **Duo (2v2)**, and **Squad (4v4 Clash Squad / BR)** formats.

> **Platform Disclaimer**: Squad War is an independent community esports organizer and is not affiliated with, endorsed, or sponsored by Garena International or Free Fire. It runs a Dual-Token Economy (`AR` entry tokens & withdrawable `A` win tokens), keeping real INR top-up/payout rails feature-flagged (`NEXT_PUBLIC_REAL_INR_ENABLED=false`) until regulatory clearances and licensed payment gateway integrations are enabled.

---

## Architecture & Tech Stack

- **Frontend & SSR/ISR**: Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript strict mode, Tailwind CSS v4, `next-intl` (`en` default + `hi` Hindi)
- **Primary Database & Auth**: Supabase PostgreSQL with Row-Level Security (RLS), private `internal` schema (`internal.match_room_secrets`), atomic PL/pgSQL RPCs, Storage buckets, and Realtime listeners (`supabase/migrations/`)
- **Edge Layer (Cloudflare Worker + D1 + R2)**: Distributed rate limiting (`edge_rate_limits`), low-latency public catalog/leaderboard/UID cache (`edge_cache`), security event logs (`edge_security_events`), and sanitized image media storage (`workers/squadwar-edge/`)
- **UID Verification & Game API**: Multi-key round-robin Free Fire player lookup with local + D1 cache, permanent one-time account UID lock, auto-filled FF nickname & level (`src/lib/freefire/`)
- **Authentication & Recovery**: Google OAuth + Email/Password signup, Cloudflare Turnstile + nonce replay protection, and Gmail SMTP/Resend 6-digit password reset OTP locked to the account's fixed email
- **Admin Vault & 10,000-Token Pool**: Master `/ffadmin` + role-scoped Staff Admins, single-click win/loss declaration with post-award passcode edit lock, player directory moderation, and 10,000-token hard-capped admin reserve pool ledger
- **SEO / SXO / AI Discoverability**: Canonical `hreflang`, JSON-LD (`Organization`, `WebSite`, `WebApplication`, `CollectionPage`, `ItemList`, `SportsEvent`, `FAQPage`, `BreadcrumbList`), dynamic `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/.well-known/llms.txt`, `/api/v1/public-markdown`, and Vercel Edge CDN caching
- **Android Wrapper**: Native Java WebView wrapper in `android-app/` (`in.squadwar.app`, Android 6–15+ edge-to-edge insets, Digital Asset Links)

---

## Repository Structure

```text
squad-war/
├── src/
│   ├── app/                  # App Router pages ([locale]/*, /api/v1/*, SEO & llms routes)
│   ├── components/           # Admin, auth, dashboard, layout, SEO, tournament, and UI primitives
│   ├── features/             # Domain services (admin, auth, results, tournaments, wallet, CMS)
│   ├── i18n/                 # next-intl routing & en/hi message dictionaries
│   ├── lib/                  # Auth, cache, Cloudflare edge client, Free Fire API, mail, security, Zod
│   ├── types/                # Strict TypeScript database & domain interfaces
│   └── proxy.ts              # Edge security headers, CSP, rate limiting, and locale/session middleware
├── workers/squadwar-edge/    # Cloudflare Worker + D1 SQLite schema + R2 upload/media proxy
├── supabase/
│   ├── migrations/           # Numbered PostgreSQL schema, RPC, RLS & treasury migrations
│   ├── tests/                # pgTAP database RLS & RPC security test suite
│   └── seed.sql              # Default bilingual CMS site_settings seed
├── tests/
│   ├── unit/                 # Vitest unit, security, caching, SEO & regression suites
│   └── e2e/                  # Playwright browser smoke & route verification tests
├── android-app/              # Native Android WebView shell, manifest, icons & APK build script
├── deploy/oracle/            # Optional Ubuntu/Docker + Nginx self-hosting deployment templates
├── scripts/                  # GitHub/Vercel live deploy & DB security audit scripts
├── vercel.json               # Vercel region (bom1), crons & CDN Edge header rules
├── wrangler.jsonc            # Cloudflare Workers + OpenNext runtime config (`squardwar`)
├── open-next.config.ts       # @opennextjs/cloudflare adapter configuration
├── docs/REPO_FILE_MAP.md     # Complete file-by-file directory & feature reference index
└── next.config.ts            # Next.js configuration, image settings & static cache policies
```

See [docs/REPO_FILE_MAP.md](docs/REPO_FILE_MAP.md) for a complete per-file guide explaining every file's responsibility and controlled features across all 540+ tracked files.

---

## Local Development Setup

```bash
git clone https://github.com/aryan-singh-0121/squardwar.git
cd squad-war
npm install --legacy-peer-deps
cp .env.example .env.local
```

Configure the required variables in `.env.local` (see `.env.example` for full documentation — **never commit `.env.local`**):

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SITE_URL` (`http://localhost:3001` locally)
- `FREEFIRE_API_BASE_URL` & `FREEFIRE_API_KEY` (supports comma-separated keys for round-robin rotation)
- `GMAIL_SMTP_USER`, `GMAIL_APP_PASSWORD` (for 6-digit password reset & withdrawal OTPs)
- `CLOUDFLARE_EDGE_WORKER_URL`, `CLOUDFLARE_EDGE_API_SECRET` (optional locally; required for D1/R2 edge offload)

Start the development server:

```bash
npm run dev
```

Or launch directly on macOS via `./Run-Squad-War.command`.

---

## Verification, Audits & Deployment

```bash
# Run lint, TypeScript strict check, Vitest unit suite & production Next.js build
npm run verify

# Static code health checks (dead code via knip, circular deps via madge)
npx knip --no-progress
npx madge --circular --extensions ts,tsx src

# End-to-end Playwright suite
npm run test:e2e

# Deploy Cloudflare Worker + D1 schema updates
bash workers/squadwar-edge/setup-d1.sh

# Build & deploy the full Next.js app to Cloudflare Workers (`squardwar`)
npm run build:cf && npx wrangler deploy --dry-run

# Full local check + git push + Vercel production deploy + live HTTP smoke test
npm run deploy -- "your commit message"
```

---

## Database & Security Architecture

- **Row-Level Security (RLS)**: Enabled across all public tables; sensitive room credentials reside exclusively in `internal.match_room_secrets` and unlock via server-verified `public.get_match_room_credentials` / seat access controls once `room_release_at` is reached.
- **Ledger & Treasury Integrity**: Every token movement writes an immutable `token_transactions` record guarded by a hard-capped `10,000` token admin pool ledger and stage-enforced withdrawal state transitions.
- **Service Worker & Cache Isolation**: `public/sw.js` excludes `/api/`, `/auth/`, `/dashboard`, `/admin`, `/ffadmin`, and `/mfa` paths while Edge CDN caching serves public pages, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/api/v1/tournaments`.

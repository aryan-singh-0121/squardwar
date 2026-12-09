# ArenaX — Free Fire Custom Tournament Management Platform

> **Compete. Dominate. Become a Legend.**

ArenaX is a production-ready, bilingual (**English & Hindi**), installable Progressive Web App (PWA) and API-ready web platform for organizing and competing in Free Fire custom tournaments across **Solo**, **Duo**, and **Squad** formats.

> **Disclaimer**: ArenaX (Squad War) is an independent community tournament platform and is not affiliated with, endorsed, or sponsored by Garena or Free Fire. It uses a Dual-Token Economy (`A` Tokens & play-only `AR` Tokens). Real ₹ deposits and INR withdrawals stay disabled (`NEXT_PUBLIC_REAL_INR_ENABLED=false`) until a licensed payment provider, KYC, and compliance rules are activated.

---

## Architecture & Tech Stack

- **Framework**: Next.js App Router (TypeScript strict mode), Server Components, Route Handlers (`/api/v1/*`)
- **Styling & Animation**: Tailwind CSS v4, shadcn/ui-pattern primitives, Framer Motion (`prefers-reduced-motion` aware)
- **Internationalization**: `next-intl` (`en` default + `hi` Hindi)
- **Validation & Security**: Zod server-side input validation, sliding-window rate limiter, XSS/URL sanitization, RBAC (`super_admin`, `tournament_manager`, `moderator`)
- **Backend & Database**: Supabase Auth (Email + Mobile OTP `+91` + Identity Linking), PostgreSQL + Row-Level Security (RLS), Private `internal` Schema (`internal.match_room_secrets`), Supabase Storage, Supabase Realtime
- **PWA**: Web App Manifest (`/manifest.webmanifest`), Service Worker (`/sw.js` with strict no-cache exclusion for room secrets, auth, and admin routes), offline fallback page, Web Push support

---

## 1. Installation Guide

```bash
git clone <your-repo-url>
cd arenax
npm install --legacy-peer-deps
cp .env.example .env.local
```

Fill in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Run development server:

```bash
npm run dev
```

---

## 2. Supabase Setup Guide

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Apply the SQL migrations in exact numerical order (`supabase/migrations/`):
   - `0001_extensions_and_schemas.sql` (creates `pgcrypto`, `pg_trgm`, and private `internal` schema)
   - `0002_core_tables.sql` (creates all 19 tables, constraints, triggers, and indexes)
   - `0003_functions_and_rpcs.sql` (creates auth profile trigger, roster-lock trigger, `register_team_for_tournament` atomic RPC, `get_match_room_credentials` secure RPC, `upsert_match_room_secret`, `submit_or_correct_match_result`, and leaderboard views)
   - `0004_rls_and_storage.sql` (enables RLS policies and creates `avatars`, `tournament-banners`, `team-logos`, `homepage-media`, and private `dispute-evidence` buckets)
3. Run `supabase/seed.sql` to initialize default bilingual `site_settings`.
4. **Configure Auth Providers in Supabase Dashboard**:
   - **Email Auth**: Enable Email provider, configure custom SMTP for production verification & password reset emails, and add `<NEXT_PUBLIC_SITE_URL>/auth/callback` to Redirect URLs.
   - **Mobile OTP (`+91`)**: Enable Phone provider and connect an SMS provider (Twilio, MessageBird, or MSG91).
   - **Account Linking**: Enable manual identity linking in Supabase Auth settings so users can link verified Email and verified Mobile on one account from `Dashboard -> Account Settings`.
   - **CAPTCHA (Recommended)**: Configure Cloudflare Turnstile keys in `.env.local` and Supabase Auth Bot Protection.
5. **Bootstrap First Super Admin**:
   After registering your admin user account, insert their `profiles.id` into `public.user_roles`:
   ```sql
   INSERT INTO public.user_roles (user_id, role)
   VALUES ('<your-user-uuid>', 'super_admin');
   ```

---

## 3. Private Room Credentials Security Model

- Room IDs and Passwords are stored exclusively in `internal.match_room_secrets`, which is NOT exposed on PostgREST public APIs.
- Players reveal room details via `POST /api/v1/matches/[matchId]/room` -> `public.get_match_room_credentials(p_match_id)` RPC, which verifies:
  1. Authenticated active user (`auth.uid()`).
  2. Approved tournament registration (`registrations.status = 'approved'`).
  3. Match assignment (`match_teams`) and active team membership (`team_members`).
  4. Match status is not cancelled/completed.
  5. Current time `>= room_release_at`.
- Response headers enforce `Cache-Control: no-store, no-cache, must-revalidate, private`, and `public/sw.js` explicitly excludes `/api/`, `/dashboard`, and `/admin` from caching.

---

## 4. Testing Instructions

```bash
# TypeScript strict check
npm run typecheck

# ESLint check
npm run lint

# Unit & Security primitive tests (Vitest)
npm test

# Production build
npm run build

# End-to-End tests (Playwright)
npx playwright install chromium
npm run test:e2e

# PostgreSQL RLS & RPC pgTAP tests (against local Supabase CLI / Docker DB)
supabase test db
```

---

## 5. Deployment Guide (Vercel + Supabase)

1. Push the repository to GitHub/GitLab.
2. Import the project in Vercel with Next.js framework preset.
3. Add all environment variables from `.env.example` in Vercel Project Settings (keep `SUPABASE_SERVICE_ROLE_KEY` server-only).
4. Update `NEXT_PUBLIC_SITE_URL` to your production domain and add `https://your-domain.com/auth/callback` to Supabase Auth Redirect URLs.
5. Deploy!

---

## 6. Future Android Client API Readiness

All core endpoints under `/api/v1/*` (`tournaments`, `auth/otp/send`, `auth/otp/verify`, `profile`, `teams`, `teams/members`, `registrations`, `matches/[matchId]/room`, `disputes`, `notifications`, `push/subscribe`) return clean JSON responses validated by Zod and backed by Supabase RLS & PostgreSQL RPCs, ready for a future native Android Kotlin/Compose client.

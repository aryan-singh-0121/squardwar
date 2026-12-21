# Squad War — Complete Git Repository File & Feature Map

Total Tracked & Indexed Files: **550** | Inline-Commented Source/SQL/Script/Config Files: **423**

> Every code, SQL migration, workflow, script, stylesheet, Java, and Android XML file includes a dedicated header comment at the top explaining what work it performs and which Squad War features it controls. Strict JSON (`*.json`, `wrangler.jsonc`), binary images, icons, and the verbatim Google verification HTML token cannot hold inline comments safely, so their complete roles and controlled features are indexed right here alongside every code file.

## `.agents/rules` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `.agents/rules/workflow.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |

## `.agents/skills` (32)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `.agents/skills/gravitas-highstakes/SKILL.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas-typescript/SKILL.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/PROMPT-TEMPLATE.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/SESSION_FAILURES.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/SKILL.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/agents/coordinator.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/agents/explore.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/agents/general.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/agents/plan.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/agents/verify.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/delegation.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/model-routing.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/reasoning.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/reconnaissance.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/recovery.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/task-contract.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/references/verification.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/adversarial-critique.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/anti-rationalization.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/context-management.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/gemini-native.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/memory-protocol.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/persona-protocol.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/subagent-patterns.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/tool-orchestration.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/resources/verification-engine.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/scripts/detect_project.py` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/scripts/doctor.py` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/scripts/run-checks.sh` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/scripts/verify.py` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/gravitas/scripts/verify.sh` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |
| `.agents/skills/karpathy-guidelines/SKILL.md` | Assistant workflow/skill helper file | Guides code review, TypeScript checks, and verification protocols (`gravitas`/`karpathy`). |

## `.github/workflows` (2)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `.github/workflows/ci.yml` | GitHub Actions CI pipeline running on every push/PR to main. | Checks leaked .env files, npm audit, ESLint, tsc --noEmit, Vitest suite & Next production build. |
| `.github/workflows/match-reminders-cron.yml` | GitHub Actions cron job executing every 5 minutes for upcoming match alerts. | Calls POST /api/v1/cron/match-reminders with Bearer CRON_SECRET for room release & reminders. |

## `android-app` (2)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `android-app/AndroidManifest.xml` | Android APK manifest/resource XML (AndroidManifest.xml) | Controls minSdk 23/targetSdk 35, cleartextTraffic=false, Internet permission & MainActivity intent filters. |
| `android-app/build-apk.sh` | Zero-Gradle Android SDK CLI script compiling & signing the Squad War WebView APK. | Compiles MainActivity.java + resources via aapt2/d8/javac, zips, aligns & signs release APK. |

## `android-app/res` (25)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `android-app/res/mipmap-anydpi-v26/ic_launcher.xml` | Android APK manifest/resource XML (ic_launcher.xml) | Configures adaptive foreground/background Android launcher icon assets across DPI buckets. |
| `android-app/res/mipmap-anydpi-v26/ic_launcher_round.xml` | Android APK manifest/resource XML (ic_launcher_round.xml) | Configures adaptive foreground/background Android launcher icon assets across DPI buckets. |
| `android-app/res/mipmap-hdpi/ic_launcher.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-hdpi/ic_launcher_foreground.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-hdpi/ic_launcher_monochrome.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-hdpi/ic_launcher_round.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-mdpi/ic_launcher.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-mdpi/ic_launcher_foreground.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-mdpi/ic_launcher_monochrome.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-mdpi/ic_launcher_round.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xhdpi/ic_launcher.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xhdpi/ic_launcher_foreground.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xhdpi/ic_launcher_monochrome.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xhdpi/ic_launcher_round.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxhdpi/ic_launcher.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxhdpi/ic_launcher_foreground.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxhdpi/ic_launcher_monochrome.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxhdpi/ic_launcher_round.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxxhdpi/ic_launcher.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxxhdpi/ic_launcher_foreground.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxxhdpi/ic_launcher_monochrome.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/mipmap-xxxhdpi/ic_launcher_round.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `android-app/res/values/ic_launcher_background.xml` | Android APK manifest/resource XML (ic_launcher_background.xml) | Configures adaptive foreground/background Android launcher icon assets across DPI buckets. |
| `android-app/res/values/styles.xml` | Android APK manifest/resource XML (styles.xml) | Sets dark launch splash window background (#08090F) & no-action-bar Android activity theme. |
| `android-app/res/xml/network_security_config.xml` | Android APK manifest/resource XML (network_security_config.xml) | Enforces HTTPS-only TLS transport blocking cleartext HTTP inside Android WebView. |

## `android-app/src` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `android-app/src/in/squadwar/app/MainActivity.java` | Android WebView MainActivity wrapper shell | Controls WindowInsets, swipe back, file uploads & strict HTTPS APK browsing. |

## `deploy/oracle` (2)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `deploy/oracle/bootstrap-oracle-ubuntu.sh` | Initial Ubuntu server setup script for Oracle Cloud Infrastructure (Docker + Nginx + Certbot). | Installs packages, opens firewall ports 80/443, configures /opt/squad-war & Nginx site proxy. |
| `deploy/oracle/nginx-squadwar.conf` | Nginx reverse-proxy rules routing static assets, private no-store routes & SSR Next.js traffic. | Enforces immutable cache on /_next/static, no-store on /api/admin/dashboard & gzip compression. |

## `docs` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `docs/REPO_FILE_MAP.md` | Complete file-by-file Git repository feature directory | Documents every tracked file (code, SQL, scripts, configs, JSON & static media). |

## `public` (8)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `public/_headers` | Cloudflare Workers Assets cache rules | Enforces 1-year immutable Cache-Control headers on `/_next/static/*`. |
| `public/file.svg` | Static vector icon/logo graphic | Lightweight inline or public SVG asset. |
| `public/globe.svg` | Static vector icon/logo graphic | Lightweight inline or public SVG asset. |
| `public/google8008b6226c39aa3d.html` | Google Search Console verification file | Exact token verified by Google Search Console property ownership check. |
| `public/next.svg` | Static vector icon/logo graphic | Lightweight inline or public SVG asset. |
| `public/sw.js` | PWA Service Worker controlling static caching, offline fallback & private route cache exclusion. | Super-Admin & Staff-Admin RBAC access control |
| `public/vercel.svg` | Static vector icon/logo graphic | Lightweight inline or public SVG asset. |
| `public/window.svg` | Static vector icon/logo graphic | Lightweight inline or public SVG asset. |

## `public/.well-known` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `public/.well-known/assetlinks.json` | Android Digital Asset Links verification | Links package `in.squadwar.app` SHA-256 certificate to web origin for Trusted Web App. |

## `public/icons` (4)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `public/icons/apple-touch-icon.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `public/icons/favicon.svg` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `public/icons/icon-192.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |
| `public/icons/icon-512.png` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |

## `public/images` (41)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `public/images/arena-page-bg.avif` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/arena-page-bg.webp` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/characters/char-booyah-queen.webp` | Avatar character portrait asset | Default preset avatar artwork assigned cleanly to player profiles & leaderboard cards. |
| `public/images/characters/char-captain.webp` | Avatar character portrait asset | Default preset avatar artwork assigned cleanly to player profiles & leaderboard cards. |
| `public/images/characters/char-rusher.webp` | Avatar character portrait asset | Default preset avatar artwork assigned cleanly to player profiles & leaderboard cards. |
| `public/images/characters/char-samurai-ghost.webp` | Avatar character portrait asset | Default preset avatar artwork assigned cleanly to player profiles & leaderboard cards. |
| `public/images/characters/char-sniper.webp` | Avatar character portrait asset | Default preset avatar artwork assigned cleanly to player profiles & leaderboard cards. |
| `public/images/characters/char-striker.webp` | Avatar character portrait asset | Default preset avatar artwork assigned cleanly to player profiles & leaderboard cards. |
| `public/images/hero-arena-bg-sm.avif` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/hero-arena-bg-sm.webp` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/hero-arena-bg.avif` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/hero-arena-bg.webp` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/hero-arena.svg` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/login-illustration.svg` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/posters/alpine-frost.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/alpine-frost.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/bermuda-royale.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/bermuda-royale.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/bimasakti-drop.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/booyah-grand-finals.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/booyah-grand-finals.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/clash-squad.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/clash-squad.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/clock-tower-rush.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/factory-roof-fist.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/factory-roof-fist.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/kalahari-blitz.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/kalahari-blitz.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/lone-wolf-1v1.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/lone-wolf-1v1.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/mars-electric-br.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/mill-warehouse-cs.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/nexterra-cyber.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/nexterra-cyber.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/peak-sniper-royale.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/peak-sniper-royale.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/purgatory-showdown.svg` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/posters/purgatory-showdown.webp` | Tournament map/arena poster asset | Static WebP artwork rendered on tournament cards and lobby detail headers. |
| `public/images/qr/arenax-upi-qr.svg` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/tournament-bermuda.svg` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |
| `public/images/tournament-clash.svg` | Homepage hero background / graphic | Optimized AVIF/WebP/SVG artwork preloaded above the fold on `/`. |

## `public/logo` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `public/logo/arenax-logo.svg` | PWA / Brand / Android launcher icon asset | Favicons, manifest icons (`192px`/`512px`), brand SVG & Android mipmap drawables. |

## `Root Configs & Guides` (26)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `.dockerignore` | Docker build-context filter excluding local secrets, tests & heavy artifacts from images. | Excludes node_modules, .next, .env*, logs, zips, playwright artifacts & .agents directories. |
| `.env.example` | Safe template of all required environment variables for Squad War without real secrets. | Documents Supabase keys, Turnstile, Gmail OTP SMTP, Cloudflare D1/R2, FreeFireApi & APK URL. |
| `.gitattributes` | Cross-platform Git line endings & diffs | Enforces Unix LF endings on scripts/code and binary tagging for images/APKs. |
| `.gitignore` | Git untracked exclusion list keeping secrets, node_modules, builds & APK keys private. | Blocks .env*, .next/, build/, *.apk, *.keystore & local credential prompt files from commits. |
| `AGENTS.md` | Next.js 16 agent rules reminder | Directs coding tools to installed Next.js docs inside node_modules. |
| `Dockerfile` | Multi-stage Node 22 Alpine container build for Squad War Next.js production server. | Installs npm deps, builds .next bundle with public env args, runs non-root user & healthcheck. |
| `LICENSE` | Repository open-source MIT license | Defines licensing terms for the repository source code. |
| `README.md` | Primary repository documentation | Architecture overview, setup steps, testing commands & security model guide. |
| `Run-Squad-War.command` | macOS double-click local dev launcher checking Node, copying .env.example & opening browser. | Auto-installs missing node_modules, picks free port 3000+ & boots npx next dev. |
| `THIRD_PARTY_LICENSES.md` | Third-party dependency license summary | Documents open-source notices for bundled packages. |
| `components.json` | shadcn/ui CLI component mapping | Maps Tailwind CSS styling and `@/components/ui` aliases cleanly. |
| `docker-compose.yml` | Docker Compose container definition for self-hosted Squad War Node app + restart policy. | Mounts .env.production, binds container port 3000 & exposes app health checks. |
| `eslint.config.mjs` | Framework/tooling config (eslint.config.mjs) controlling build, lint, or test setup. |  |
| `knip.json` | Dead-code analyzer configuration | Configures public/sw.js and Worker entrypoints for `npx knip` static audit. |
| `next.config.ts` | Framework/tooling config (next.config.ts) controlling build, lint, or test setup. |  |
| `open-next.config.ts` | Cloudflare OpenNext adapter configuration | Configures `@opennextjs/cloudflare` server/edge adapter behavior for Workers builds. |
| `package-lock.json` | Locked dependency resolution tree | Guarantees reproducible deterministic npm ci / Vercel / Docker builds. |
| `package.json` | NPM workspace manifest & scripts | Declares Next 16, React 19, Supabase, Zod, next-intl & verify/deploy scripts. |
| `playwright.config.ts` | Framework/tooling config (playwright.config.ts) controlling build, lint, or test setup. |  |
| `railway.toml` | Railway Railpack build, memory-bounded runtime & `/api/health` deploy configuration. | Configures Railway `RAILPACK` build, `NODE_OPTIONS` heap cap, healthcheckPath & restart policy. |
| `render.yaml` | Render free-tier Blueprint spec for one-click Squad War Node web service hosting. | Configures Singapore `plan: free` web service, `/api/health` check, proxy flags & secret prompts. |
| `skills-lock.json` | Installed agent skills lockfile | Records versions/hashes of workspace `.agents/` assistant skills. |
| `tsconfig.json` | Strict TypeScript compiler config | Sets `@/*` path alias, bundler module resolution, strict mode & Next TS plugin. |
| `vercel.json` | Vercel edge & cron config | Pins Mumbai `bom1` region, sets CDN Cache-Control on robots/sitemap/manifest & 2 crons. |
| `vitest.config.mjs` | Framework/tooling config (vitest.config.mjs) controlling build, lint, or test setup. |  |
| `wrangler.jsonc` | Cloudflare Workers deployment config (`squardwar`) | Configures `.open-next/worker.js`, `ASSETS`, `IMAGES`, `WORKER_SELF_REFERENCE` (`squardwar`), logs & traces. |

## `scripts` (3)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `scripts/deploy-live.sh` | One-command release script testing, building, committing to GitHub & deploying to Vercel. | Verifies .env.local untracked, runs lint/typecheck/tests/build, git pushes & runs 6 HTTP smoke checks. |
| `scripts/deploy-oracle.sh` | Rsync + SSH Docker deployment automation targeting Oracle Cloud Ubuntu VPS hosting. | Syncs repo cleanly over SSH, rebuilds Docker compose container & restarts production web service. |
| `scripts/run-db-security-tests.mjs` | Deployment / PostgreSQL RLS audit automation script (run-db-security-tests). | Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control |

## `src` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/proxy.ts` | Edge request proxy enforcing CSP, Cloudflare origin guard, API rate limits, X-Robots-Tag & auth. | Room seat booking, Team A/B selection & seat switching, Fixed-email 6-digit OTP emails (SMTP/Resend), Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control (+2 more) |

## `src/app` (143)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/app/.well-known/llms.txt/route.ts` | App Router metadata/PWA/auth route handler (route). | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/about/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/about. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/admin/announcements/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/announcements. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/cms/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/cms. | @/features/website-editor/service, @/features/auth/session, @/lib/supabase/server, @/components/admin/cms-editor |
| `src/app/[locale]/admin/cms/preview/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/cms/preview. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/controls/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/controls. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/disputes/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/disputes. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /[locale]/admin. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/ledger/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/ledger. | 10,000-token admin reserve pool accounting, Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/admin/logs/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/logs. | UPI QR top-up / withdrawal processing & proof flow |
| `src/app/[locale]/admin/matches/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/matches. | Room seat booking, Team A/B selection & seat switching |
| `src/app/[locale]/admin/media/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/media. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/notifications/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/notifications. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin. | @/lib/supabase/server, @/lib/supabase/admin, @/features/auth/session, @/features/admin/staff-quotas (+4 more) |
| `src/app/[locale]/admin/payments/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/payments. | 10,000-token admin reserve pool accounting, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `src/app/[locale]/admin/payouts/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/payouts. | 10,000-token admin reserve pool accounting, Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `src/app/[locale]/admin/players/[userId]/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/players/[userId]. | Player Profile Unavailable, Player Not Found |
| `src/app/[locale]/admin/players/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/players. | Dual-Token (A win / AR entry) balance & rules, Player freeze, account pause & withdrawal pause toggles |
| `src/app/[locale]/admin/registrations/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/registrations. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/results/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/results. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/staff/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/staff. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/support/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/support. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/tokens/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/tokens. | 10,000-token admin reserve pool accounting, Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/admin/tournaments/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/admin/tournaments. | Encrypted Custom Room ID & Password reveal |
| `src/app/[locale]/contact/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/contact. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/dashboard/history/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/history. | UPI QR top-up / withdrawal processing & proof flow |
| `src/app/[locale]/dashboard/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /[locale]/dashboard. | Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles |
| `src/app/[locale]/dashboard/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/dashboard/matches/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/matches. | Encrypted Custom Room ID & Password reveal |
| `src/app/[locale]/dashboard/notifications/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/notifications. | @/features/auth/session, @/features/notifications/service, @/components/dashboard/notifications-client |
| `src/app/[locale]/dashboard/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard. | Dual-Token (A win / AR entry) balance & rules, L1 + Cloudflare D1 + Next.js ISR caching |
| `src/app/[locale]/dashboard/profile/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/profile. | @/features/auth/session, @/lib/permissions/roles, @/features/admin/user-controls, @/features/website-editor/service (+1 more) |
| `src/app/[locale]/dashboard/registrations/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/registrations. | @/lib/supabase/server, @/features/auth/session, @/components/dashboard/registration-list |
| `src/app/[locale]/dashboard/results/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/results. | @/features/auth/session, @/features/results/history, @/components/dashboard/match-history-client |
| `src/app/[locale]/dashboard/settings/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/settings. | @/features/auth/session, @/lib/permissions/roles, @/features/admin/user-controls, @/features/website-editor/service (+1 more) |
| `src/app/[locale]/dashboard/support/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/support. | @/lib/supabase/server, @/features/auth/session, @/components/dashboard/dispute-center, @/components/dashboard/support-chat-client (+2 more) |
| `src/app/[locale]/dashboard/teams/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/teams. | @/lib/supabase/server, @/features/auth/session, @/components/dashboard/team-manager |
| `src/app/[locale]/dashboard/tickets/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/tickets. | @/features/auth/session, @/features/tournaments/room-access, @/components/dashboard/match-tickets-client |
| `src/app/[locale]/dashboard/wallet/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/dashboard/wallet. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `src/app/[locale]/duo-tournaments/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/duo-tournaments. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/error.tsx` | App Router metadata/PWA/auth route handler (error). | Temporary Page Glitch |
| `src/app/[locale]/faq/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/faq. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/ffadmin/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /[locale]/ffadmin. |  |
| `src/app/[locale]/ffadmin/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/ffadmin. | Super-Admin & Staff-Admin RBAC access control, SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/forgot-password/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /[locale]/forgot-password. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/forgot-password/page.tsx` | Next.js Client page rendering view & SEO metadata for /[locale]/forgot-password. | One-time permanent Free Fire UID/IGN/level account lock, Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard |
| `src/app/[locale]/how-to-join/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/how-to-join. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /[locale]. | @/i18n/routing, @/features/website-editor/service, @/components/layout/locale-shell-client, @/components/analytics/umami-script (+1 more) |
| `src/app/[locale]/leaderboard/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/leaderboard. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/licenses/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/licenses. | Cloudflare Turnstile bot protection & nonce replay guard, SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/login/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/login. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/maintenance/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/maintenance. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/mfa/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/mfa. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/not-found.tsx` | App Router metadata/PWA/auth route handler (not-found). | Page Not Found |
| `src/app/[locale]/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]. | Dual-Token (A win / AR entry) balance & rules, SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/privacy-policy/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/privacy-policy. | Cloudflare Turnstile bot protection & nonce replay guard, SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/register/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/register. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/reset-password/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /[locale]/reset-password. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/reset-password/page.tsx` | Next.js Client page rendering view & SEO metadata for /[locale]/reset-password. | @/i18n/navigation, @/lib/supabase/client, @/lib/supabase/env, @/components/ui/card (+4 more) |
| `src/app/[locale]/rules/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/rules/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/rules. | Dual-Token (A win / AR entry) balance & rules, SEO/SXO canonical metadata, JSON-LD & AI crawler headers, UPI QR top-up / withdrawal processing & proof flow |
| `src/app/[locale]/settings/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/settings/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/settings. | Settings |
| `src/app/[locale]/solo-tournaments/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/solo-tournaments. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/squad-tournaments/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/squad-tournaments. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/staff-admin/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/staff-admin. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/[locale]/terms/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/terms. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/tournaments/[slug]/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/tournaments/[slug]/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/tournaments/[slug]. | Room seat booking, Team A/B selection & seat switching, SEO/SXO canonical metadata, JSON-LD & AI crawler headers, Match countdown HUD & IST start-time scheduler |
| `src/app/[locale]/tournaments/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/tournaments/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/tournaments. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/[locale]/winners/loading.tsx` | App Router metadata/PWA/auth route handler (loading). |  |
| `src/app/[locale]/winners/page.tsx` | Next.js Server page rendering view & SEO metadata for /[locale]/winners. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers, Rolling 7-day winners & daily IST leaderboard standings |
| `src/app/api/health/route.ts` | Lightweight unauthenticated runtime health check endpoint (`GET`/`HEAD` `/api/health`). | Railway/Render/Docker readiness probes with zero DB overhead and `Cache-Control: no-store`. |
| `src/app/api/v1/admin/announcements/route.ts` | Backend API route (POST) handling /api/v1/admin/announcements requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/cms/route.ts` | Backend API route (POST) handling /api/v1/admin/cms requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/matches/pause/route.ts` | Backend API route (POST) handling /api/v1/admin/matches/pause requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/matches/route.ts` | Backend API route (POST/PUT/PATCH) handling /api/v1/admin/matches requests. | Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/matches/seats/route.ts` | Backend API route (GET/POST/DELETE) handling /api/v1/admin/matches/seats requests. | Room seat booking, Team A/B selection & seat switching, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/matches/winners/route.ts` | Backend API route (GET/POST) handling /api/v1/admin/matches/winners requests. | Passcode-protected (922915) post-award winner/token edits, Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/mfa-verify/route.ts` | Backend API route (POST) handling /api/v1/admin/mfa-verify requests. | Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/notifications/push/route.ts` | Backend API route (POST) handling /api/v1/admin/notifications/push requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/players/route.ts` | Backend API route (GET/PATCH/POST/DELETE) handling /api/v1/admin/players requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles |
| `src/app/api/v1/admin/registrations/export/route.ts` | Backend API route (GET) handling /api/v1/admin/registrations/export requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/results/route.ts` | Backend API route (POST/PUT) handling /api/v1/admin/results requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/staff/route.ts` | Backend API route (GET/POST/PATCH/DELETE) handling /api/v1/admin/staff requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/admin/tokens/route.ts` | Backend API route (GET/POST/PATCH/PUT/DELETE) handling /api/v1/admin/tokens requests. | Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `src/app/api/v1/admin/tournaments/[id]/inspect/route.ts` | Backend API route (GET/PATCH/POST) handling /api/v1/admin/tournaments/[id]/inspect requests. | Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles |
| `src/app/api/v1/admin/upi/route.ts` | Backend API route (GET/POST) handling /api/v1/admin/upi requests. | Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `src/app/api/v1/analytics/ga4-init/route.ts` | Backend API route (GET) handling /api/v1/analytics/ga4-init requests. |  |
| `src/app/api/v1/auth/email-otp/route.ts` | Backend API route (POST) handling /api/v1/auth/email-otp requests. |  |
| `src/app/api/v1/auth/free-code/route.ts` | Backend API route (POST) handling /api/v1/auth/free-code requests. | @/lib/supabase/server |
| `src/app/api/v1/auth/mfa-status/route.ts` | Backend API route (GET/POST) handling /api/v1/auth/mfa-status requests. | @/lib/supabase/server, @/lib/auth/mfa, @/lib/permissions/roles, @/types/database |
| `src/app/api/v1/auth/otp/send/route.ts` | Backend API route (POST) handling /api/v1/auth/otp/send requests. |  |
| `src/app/api/v1/auth/otp/verify/route.ts` | Backend API route (POST) handling /api/v1/auth/otp/verify requests. |  |
| `src/app/api/v1/auth/password-reset/otp/route.ts` | Backend API route (POST) handling /api/v1/auth/password-reset/otp requests. | Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking |
| `src/app/api/v1/auth/register/route.ts` | Backend API route (POST) handling /api/v1/auth/register requests. | Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking |
| `src/app/api/v1/auth/session-summary/route.ts` | Backend API route (GET) handling /api/v1/auth/session-summary requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/cron/cache-cleanup/route.ts` | Backend API route (GET/POST) handling /api/v1/cron/cache-cleanup requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/cron/match-reminders/route.ts` | Backend API route (GET/POST) handling /api/v1/cron/match-reminders requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/disputes/route.ts` | Backend API route (POST/PATCH) handling /api/v1/disputes requests. | Automated match reminders & Web Push delivery, Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/ffadmin/captcha/route.ts` | Backend API route (GET) handling /api/v1/ffadmin/captcha requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/ffadmin/login/route.ts` | Backend API route (POST) handling /api/v1/ffadmin/login requests. | Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/ffadmin/logout/route.ts` | Backend API route (POST) handling /api/v1/ffadmin/logout requests. | Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/freefire/player/route.ts` | Backend API route (GET) handling /api/v1/freefire/player requests. | Free Fire UID lookup & multi-key round-robin check, One-time permanent Free Fire UID/IGN/level account lock, Distributed rate limiting & Cloudflare D1 tracking |
| `src/app/api/v1/matches/[matchId]/room/route.ts` | Backend API route (POST) handling /api/v1/matches/[matchId]/room requests. | Encrypted Custom Room ID & Password reveal, Distributed rate limiting & Cloudflare D1 tracking |
| `src/app/api/v1/notifications/route.ts` | Backend API route (GET/PATCH) handling /api/v1/notifications requests. | @/lib/supabase/server, @/lib/supabase/auth-fast, @/lib/cache/tags |
| `src/app/api/v1/payments/email-verify/route.ts` | Backend API route (POST) handling /api/v1/payments/email-verify requests. | Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, Fixed-email 6-digit OTP emails (SMTP/Resend), Super-Admin & Staff-Admin RBAC access control (+1 more) |
| `src/app/api/v1/profile/contact/route.ts` | Backend API route (POST) handling /api/v1/profile/contact requests. | MFA / AAL2 step-up enforcement |
| `src/app/api/v1/profile/generate-username/route.ts` | Backend API route (POST) handling /api/v1/profile/generate-username requests. | @/lib/supabase/server, @/lib/supabase/admin, @/lib/utilities/username |
| `src/app/api/v1/profile/route.ts` | Backend API route (GET/PATCH) handling /api/v1/profile requests. | Free Fire UID lookup & multi-key round-robin check, MFA / AAL2 step-up enforcement |
| `src/app/api/v1/profile/verify-lock/route.ts` | Backend API route (POST) handling /api/v1/profile/verify-lock requests. | @/lib/supabase/server, @/lib/auth/profile-lock, @/lib/cache/tags |
| `src/app/api/v1/public-markdown/route.ts` | Backend API route (GET/HEAD) handling /api/v1/public-markdown requests. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/api/v1/push/subscribe/route.ts` | Backend API route (POST) handling /api/v1/push/subscribe requests. | Distributed rate limiting & Cloudflare D1 tracking |
| `src/app/api/v1/referrals/route.ts` | Backend API route (GET/POST) handling /api/v1/referrals requests. | Dual-Token (A win / AR entry) balance & rules |
| `src/app/api/v1/registrations/quick-entry/route.ts` | Backend API route (POST) handling /api/v1/registrations/quick-entry requests. | Free Fire UID lookup & multi-key round-robin check, One-time permanent Free Fire UID/IGN/level account lock, Room seat booking, Team A/B selection & seat switching, Distributed rate limiting & Cloudflare D1 tracking (+3 more) |
| `src/app/api/v1/registrations/route.ts` | Backend API route (POST/PATCH) handling /api/v1/registrations requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/registrations/switch-seat/route.ts` | Backend API route (POST) handling /api/v1/registrations/switch-seat requests. | Room seat booking, Team A/B selection & seat switching, Distributed rate limiting & Cloudflare D1 tracking, Player freeze, account pause & withdrawal pause toggles |
| `src/app/api/v1/security/turnstile/verify/route.ts` | Backend API route (GET/POST) handling /api/v1/security/turnstile/verify requests. | Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/staff-admin/login/route.ts` | Backend API route (POST) handling /api/v1/staff-admin/login requests. | Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/support/chat/route.ts` | Backend API route (GET/POST/PATCH) handling /api/v1/support/chat requests. | Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/teams/members/route.ts` | Backend API route (POST/DELETE) handling /api/v1/teams/members requests. | @/lib/supabase/server, @/lib/validation/schemas, @/lib/utilities/cn, @/lib/utilities/upload-security |
| `src/app/api/v1/teams/route.ts` | Backend API route (GET/POST) handling /api/v1/teams requests. | @/lib/supabase/server, @/lib/supabase/auth-fast, @/lib/validation/schemas |
| `src/app/api/v1/tournaments/my-access/route.ts` | Backend API route (GET) handling /api/v1/tournaments/my-access requests. | Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal |
| `src/app/api/v1/tournaments/report/route.ts` | Backend API route (GET/POST) handling /api/v1/tournaments/report requests. | Distributed rate limiting & Cloudflare D1 tracking |
| `src/app/api/v1/tournaments/route.ts` | Backend API route (GET/POST/PATCH/DELETE) handling /api/v1/tournaments requests. | Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, L1 + Cloudflare D1 + Next.js ISR caching, Super-Admin & Staff-Admin RBAC access control (+1 more) |
| `src/app/api/v1/uploads/route.ts` | Backend API route (POST) handling /api/v1/uploads requests. | Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control |
| `src/app/api/v1/wallet/route.ts` | Backend API route (GET/POST) handling /api/v1/wallet requests. | Dual-Token (A win / AR entry) balance & rules, Distributed rate limiting & Cloudflare D1 tracking, MFA / AAL2 step-up enforcement, Player freeze, account pause & withdrawal pause toggles (+1 more) |
| `src/app/api/v1/wallet/topup/route.ts` | Backend API route (GET/POST/PATCH) handling /api/v1/wallet/topup requests. | Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control (+2 more) |
| `src/app/api/v1/wallet/withdraw-otp/route.ts` | Backend API route (POST) handling /api/v1/wallet/withdraw-otp requests. |  |
| `src/app/auth/callback/route.ts` | App Router metadata/PWA/auth route handler (route). | @/lib/supabase/server, @/lib/supabase/admin, @/features/admin/user-controls, @/lib/utilities/username (+4 more) |
| `src/app/favicon.ico` | Repository tracked asset/file | Supporting project file tracked in Git. |
| `src/app/globals.css` | Global Tailwind v4 stylesheet & safe-area mobile CSS tokens | Controls theme custom properties (--ax-*), fonts & WebView viewport insets. |
| `src/app/layout.tsx` | Next.js Server layout wrapper gating providers, nav & access for /. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/llms-full.txt/route.ts` | App Router metadata/PWA/auth route handler (route). | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/llms.txt/route.ts` | App Router metadata/PWA/auth route handler (route). | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/manifest.ts` | App Router metadata/PWA/auth route handler (manifest). |  |
| `src/app/not-found.tsx` | App Router metadata/PWA/auth route handler (not-found). | Page Not Found |
| `src/app/offline/page.tsx` | Next.js Server page rendering view & SEO metadata for /offline. | You are Offline |
| `src/app/page.tsx` | Next.js Server page rendering view & SEO metadata for /. | @/i18n/routing |
| `src/app/robots.ts` | App Router metadata/PWA/auth route handler (robots). | Super-Admin & Staff-Admin RBAC access control, SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/app/sitemap.ts` | App Router metadata/PWA/auth route handler (sitemap). | L1 + Cloudflare D1 + Next.js ISR caching |

## `src/components` (90)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/components/admin/admin-sidebar-nav.tsx` | Admin Console component (admin-sidebar-nav) managing tournament/match/player/finance operations. | @/i18n/navigation |
| `src/components/admin/admin-splash-intro.tsx` | Admin Console component (admin-splash-intro) managing tournament/match/player/finance operations. |  |
| `src/components/admin/announcements-manager.tsx` | Admin Console component (announcements-manager) managing tournament/match/player/finance operations. | Announcements History |
| `src/components/admin/cache-cleanup-card.tsx` | Admin Console component (cache-cleanup-card) managing tournament/match/player/finance operations. | @/i18n/navigation, @/lib/cache/retention, @/components/ui/card, @/components/ui/button (+1 more) |
| `src/components/admin/cms-editor.tsx` | Admin Console component (cms-editor) managing tournament/match/player/finance operations. | Live Theme Preview, Bilingual FAQ Items |
| `src/components/admin/confirm-action-dialog.tsx` | Admin Console component (confirm-action-dialog) managing tournament/match/player/finance operations. | @/components/ui/button, @/components/ui/input, @/components/ui/label |
| `src/components/admin/declare-winners-panel.tsx` | Admin Console component (declare-winners-panel) managing tournament/match/player/finance operations. | Passcode-protected (922915) post-award winner/token edits, UPI QR top-up / withdrawal processing & proof flow |
| `src/components/admin/disputes-manager.tsx` | Admin Console component (disputes-manager) managing tournament/match/player/finance operations. | @/i18n/navigation, @/lib/supabase/client, @/types/database, @/components/ui/card (+3 more) |
| `src/components/admin/ffadmin-login-form.tsx` | Admin Console component (ffadmin-login-form) managing tournament/match/player/finance operations. | Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control |
| `src/components/admin/ffadmin-logout-button.tsx` | Admin Console component (ffadmin-logout-button) managing tournament/match/player/finance operations. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/admin/finance/admin-token-pool-overview.tsx` | Admin Console component (admin-token-pool-overview) managing tournament/match/player/finance operations. | UPI QR top-up / withdrawal processing & proof flow |
| `src/components/admin/finance/finance-subnav.tsx` | Admin Console component (finance-subnav) managing tournament/match/player/finance operations. | UPI QR top-up / withdrawal processing & proof flow |
| `src/components/admin/finance/token-adjust-panel.tsx` | Admin Console component (token-adjust-panel) managing tournament/match/player/finance operations. | Dual-Token (A win / AR entry) balance & rules |
| `src/components/admin/finance/treasury-ledger-panel.tsx` | Admin Console component (treasury-ledger-panel) managing tournament/match/player/finance operations. | Dual-Token (A win / AR entry) balance & rules |
| `src/components/admin/finance/types.ts` | Admin Console component (types) managing tournament/match/player/finance operations. | UPI QR top-up / withdrawal processing & proof flow, Validated image upload & R2/Supabase media storage |
| `src/components/admin/finance/upi-payments-panel.tsx` | Admin Console component (upi-payments-panel) managing tournament/match/player/finance operations. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `src/components/admin/finance/withdrawals-panel.tsx` | Admin Console component (withdrawals-panel) managing tournament/match/player/finance operations. | UPI QR top-up / withdrawal processing & proof flow |
| `src/components/admin/match-manager.tsx` | Admin Console component (match-manager) managing tournament/match/player/finance operations. | Room seat booking, Team A/B selection & seat switching, Encrypted Custom Room ID & Password reveal, Match countdown HUD & IST start-time scheduler, Validated image upload & R2/Supabase media storage |
| `src/components/admin/media-library.tsx` | Admin Console component (media-library) managing tournament/match/player/finance operations. | Validated image upload & R2/Supabase media storage |
| `src/components/admin/player-manager.tsx` | Admin Console component (player-manager) managing tournament/match/player/finance operations. | Dual-Token (A win / AR entry) balance & rules, Player freeze, account pause & withdrawal pause toggles |
| `src/components/admin/push-notifications-manager.tsx` | Admin Console component (push-notifications-manager) managing tournament/match/player/finance operations. | Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery |
| `src/components/admin/quick-datetime-picker.tsx` | Admin Console component (quick-datetime-picker) managing tournament/match/player/finance operations. | Match countdown HUD & IST start-time scheduler |
| `src/components/admin/registration-manager.tsx` | Admin Console component (registration-manager) managing tournament/match/player/finance operations. | UPI QR top-up / withdrawal processing & proof flow |
| `src/components/admin/results-manager.tsx` | Admin Console component (results-manager) managing tournament/match/player/finance operations. | Published Match Results |
| `src/components/admin/site-master-controls.tsx` | Admin Console component (site-master-controls) managing tournament/match/player/finance operations. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/admin/staff-login-form.tsx` | Admin Console component (staff-login-form) managing tournament/match/player/finance operations. | Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control |
| `src/components/admin/staff-manager.tsx` | Admin Console component (staff-manager) managing tournament/match/player/finance operations. | Staff Admins |
| `src/components/admin/support-chat-manager.tsx` | Admin Console component (support-chat-manager) managing tournament/match/player/finance operations. | @/components/ui/card, @/components/ui/input, @/components/ui/button, @/components/ui/badge |
| `src/components/admin/tournament-inspect-console.tsx` | Admin Console component (tournament-inspect-console) managing tournament/match/player/finance operations. | Passcode-protected (922915) post-award winner/token edits, Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal |
| `src/components/admin/tournament-manager.tsx` | Admin Console component (tournament-manager) managing tournament/match/player/finance operations. | Dual-Token (A win / AR entry) balance & rules, Match countdown HUD & IST start-time scheduler, Validated image upload & R2/Supabase media storage |
| `src/components/admin/use-admin-gate-form.ts` | Admin Console component (use-admin-gate-form) managing tournament/match/player/finance operations. | Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control |
| `src/components/analytics/ga4-script.tsx` | Shared interactive React UI primitive (ga4-script) used across Squad War screens. |  |
| `src/components/analytics/umami-script.tsx` | Shared interactive React UI primitive (umami-script) used across Squad War screens. |  |
| `src/components/animations/motion-primitives.tsx` | Shared interactive React UI primitive (motion-primitives) used across Squad War screens. |  |
| `src/components/animations/tournament-hud.tsx` | Shared interactive React UI primitive (tournament-hud) used across Squad War screens. | Match countdown HUD & IST start-time scheduler |
| `src/components/auth/mfa-panel.tsx` | Shared interactive React UI primitive (mfa-panel) used across Squad War screens. | Google Authenticator (2FA), Set Up Google Authenticator, Verify Your Identity |
| `src/components/dashboard/account-linking.tsx` | Player Dashboard UI component (account-linking) controlling wallet/profile/teams/tickets/disputes. | @/lib/supabase/client, @/i18n/navigation, @/lib/utilities/posters, @/lib/constants/app-download (+8 more) |
| `src/components/dashboard/dashboard-chrome.tsx` | Player Dashboard UI component (dashboard-chrome) controlling wallet/profile/teams/tickets/disputes. | @/i18n/navigation, @/components/ui/badge, @/components/dashboard/dashboard-nav-pills |
| `src/components/dashboard/dashboard-nav-pills.tsx` | Player Dashboard UI component (dashboard-nav-pills) controlling wallet/profile/teams/tickets/disputes. | @/i18n/navigation |
| `src/components/dashboard/dispute-center.tsx` | Player Dashboard UI component (dispute-center) controlling wallet/profile/teams/tickets/disputes. | Validated image upload & R2/Supabase media storage |
| `src/components/dashboard/match-history-client.tsx` | Player Dashboard UI component (match-history-client) controlling wallet/profile/teams/tickets/disputes. | UPI QR top-up / withdrawal processing & proof flow |
| `src/components/dashboard/match-room-reveal.tsx` | Player Dashboard UI component (match-room-reveal) controlling wallet/profile/teams/tickets/disputes. | @/features/tournaments/room-reveal-client, @/lib/utilities/cn, @/i18n/navigation, @/components/ui/card (+2 more) |
| `src/components/dashboard/match-tickets-client.tsx` | Player Dashboard UI component (match-tickets-client) controlling wallet/profile/teams/tickets/disputes. | @/lib/utilities/cn, @/i18n/navigation, @/features/tournaments/room-reveal-client, @/components/realtime/live-sync-listener (+3 more) |
| `src/components/dashboard/notifications-client.tsx` | Player Dashboard UI component (notifications-client) controlling wallet/profile/teams/tickets/disputes. | @/i18n/navigation, @/types/database, @/lib/utilities/cn, @/components/ui/card (+2 more) |
| `src/components/dashboard/profile-form.tsx` | Player Dashboard UI component (profile-form) controlling wallet/profile/teams/tickets/disputes. | Validated image upload & R2/Supabase media storage |
| `src/components/dashboard/profile-settings-hub.tsx` | Player Dashboard UI component (profile-settings-hub) controlling wallet/profile/teams/tickets/disputes. | @/types/database, @/components/dashboard/profile-form, @/components/dashboard/account-linking |
| `src/components/dashboard/referral-rewards-panel.tsx` | Player Dashboard UI component (referral-rewards-panel) controlling wallet/profile/teams/tickets/disputes. | @/components/ui/card, @/components/ui/button, @/components/ui/input, @/components/ui/badge |
| `src/components/dashboard/registration-list.tsx` | Player Dashboard UI component (registration-list) controlling wallet/profile/teams/tickets/disputes. | Tournament Registrations |
| `src/components/dashboard/support-chat-client.tsx` | Player Dashboard UI component (support-chat-client) controlling wallet/profile/teams/tickets/disputes. | @/components/ui/card, @/components/ui/input, @/components/ui/label, @/components/ui/button (+1 more) |
| `src/components/dashboard/team-manager.tsx` | Player Dashboard UI component (team-manager) controlling wallet/profile/teams/tickets/disputes. | Validated image upload & R2/Supabase media storage |
| `src/components/dashboard/wallet-ledger-client.tsx` | Player Dashboard UI component (wallet-ledger-client) controlling wallet/profile/teams/tickets/disputes. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `src/components/layout/brand-logo.tsx` | Global shell UI component (brand-logo) managing nav, notifications, APK prompt & maintenance screen. |  |
| `src/components/layout/device-cookie-sync.tsx` | Global shell UI component (device-cookie-sync) managing nav, notifications, APK prompt & maintenance screen. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/layout/guest-login-popup.tsx` | Global shell UI component (guest-login-popup) managing nav, notifications, APK prompt & maintenance screen. | @/i18n/navigation, @/components/ui/button |
| `src/components/layout/hero-dashboard-cta.tsx` | Global shell UI component (hero-dashboard-cta) managing nav, notifications, APK prompt & maintenance screen. | @/i18n/navigation, @/components/ui/button |
| `src/components/layout/lazy-ambient-popups.tsx` | Global shell UI component (lazy-ambient-popups) managing nav, notifications, APK prompt & maintenance screen. |  |
| `src/components/layout/locale-shell-client.tsx` | Global shell UI component (locale-shell-client) managing nav, notifications, APK prompt & maintenance screen. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/layout/maintenance-screen.tsx` | Global shell UI component (maintenance-screen) managing nav, notifications, APK prompt & maintenance screen. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/layout/mobile-bottom-nav.tsx` | Global shell UI component (mobile-bottom-nav) managing nav, notifications, APK prompt & maintenance screen. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/layout/navbar.tsx` | Global shell UI component (navbar) managing nav, notifications, APK prompt & maintenance screen. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/layout/notification-bell.tsx` | Global shell UI component (notification-bell) managing nav, notifications, APK prompt & maintenance screen. | @/i18n/navigation, @/lib/supabase/client, @/lib/supabase/env |
| `src/components/layout/notification-popup.tsx` | Global shell UI component (notification-popup) managing nav, notifications, APK prompt & maintenance screen. | @/lib/supabase/client, @/lib/supabase/env, @/i18n/navigation, @/components/ui/button |
| `src/components/layout/pwa-register.tsx` | Global shell UI component (pwa-register) managing nav, notifications, APK prompt & maintenance screen. | Super-Admin & Staff-Admin RBAC access control |
| `src/components/layout/referral-reward-popup.tsx` | Global shell UI component (referral-reward-popup) managing nav, notifications, APK prompt & maintenance screen. | Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control |
| `src/components/realtime/live-sync-listener.tsx` | Shared interactive React UI primitive (live-sync-listener) used across Squad War screens. | @/i18n/navigation, @/lib/supabase/env |
| `src/components/security/turnstile-widget.tsx` | Shared interactive React UI primitive (turnstile-widget) used across Squad War screens. | Cloudflare Turnstile bot protection & nonce replay guard |
| `src/components/seo/json-ld.tsx` | SEO/SXO UI component (json-ld) emitting JSON-LD schemas, breadcrumbs & mode landing views. |  |
| `src/components/seo/mode-tournaments-view.tsx` | SEO/SXO UI component (mode-tournaments-view) emitting JSON-LD schemas, breadcrumbs & mode landing views. | @/i18n/navigation, @/features/tournaments/service, @/components/tournament/tournament-card, @/components/seo/public-landing-shell (+1 more) |
| `src/components/seo/public-landing-shell.tsx` | SEO/SXO UI component (public-landing-shell) emitting JSON-LD schemas, breadcrumbs & mode landing views. | Explore Squad War Resources |
| `src/components/tournament/home-tournament-filter.tsx` | Tournament UI component (home-tournament-filter) managing cards, filters, countdowns, or seat maps. | @/i18n/navigation, @/types/database, @/components/ui/input, @/components/ui/button (+1 more) |
| `src/components/tournament/interactive-room-seat-map.tsx` | Tournament UI component (interactive-room-seat-map) managing cards, filters, countdowns, or seat maps. | Room seat booking, Team A/B selection & seat switching |
| `src/components/tournament/match-room-seat-grid.tsx` | Tournament UI component (match-room-seat-grid) managing cards, filters, countdowns, or seat maps. | Room seat booking, Team A/B selection & seat switching, UPI QR top-up / withdrawal processing & proof flow |
| `src/components/tournament/quick-enroll-modal.tsx` | Tournament UI component (quick-enroll-modal) managing cards, filters, countdowns, or seat maps. | Dual-Token (A win / AR entry) balance & rules, Room seat booking, Team A/B selection & seat switching |
| `src/components/tournament/rankings-tables.tsx` | Tournament UI component (rankings-tables) managing cards, filters, countdowns, or seat maps. | @/features/results/service, @/lib/utilities/cn, @/lib/utilities/posters |
| `src/components/tournament/realtime-leaderboard.tsx` | Tournament UI component (realtime-leaderboard) managing cards, filters, countdowns, or seat maps. | @/i18n/navigation, @/lib/supabase/env |
| `src/components/tournament/tournament-card.tsx` | Tournament UI component (tournament-card) managing cards, filters, countdowns, or seat maps. | Match countdown HUD & IST start-time scheduler |
| `src/components/tournament/tournament-detail-interactive.tsx` | Tournament UI component (tournament-detail-interactive) managing cards, filters, countdowns, or seat maps. | Room seat booking, Team A/B selection & seat switching |
| `src/components/tournament/tournament-explorer.tsx` | Tournament UI component (tournament-explorer) managing cards, filters, countdowns, or seat maps. | @/components/ui/esports-select, @/types/database, @/components/ui/input, @/components/ui/button (+2 more) |
| `src/components/tournament/tournament-room-access-card.tsx` | Tournament UI component (tournament-room-access-card) managing cards, filters, countdowns, or seat maps. | @/i18n/navigation, @/features/tournaments/room-access, @/components/ui/badge, @/components/animations/tournament-hud |
| `src/components/tournament/tournament-rules-toggle.tsx` | Tournament UI component (tournament-rules-toggle) managing cards, filters, countdowns, or seat maps. | @/components/ui/card |
| `src/components/tournament/tournament-scoring-toggle.tsx` | Tournament UI component (tournament-scoring-toggle) managing cards, filters, countdowns, or seat maps. | @/components/ui/badge |
| `src/components/ui/badge.tsx` | Shared interactive React UI primitive (badge) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/button.tsx` | Shared interactive React UI primitive (button) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/card.tsx` | Shared interactive React UI primitive (card) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/esports-select.tsx` | Shared interactive React UI primitive (esports-select) used across Squad War screens. |  |
| `src/components/ui/input.tsx` | Shared interactive React UI primitive (input) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/label.tsx` | Shared interactive React UI primitive (label) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/tabs.tsx` | Shared interactive React UI primitive (tabs) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/textarea.tsx` | Shared interactive React UI primitive (textarea) used across Squad War screens. | @/lib/utilities/cn |
| `src/components/ui/upi-payment-qr-card.tsx` | Shared interactive React UI primitive (upi-payment-qr-card) used across Squad War screens. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |

## `src/features` (21)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/features/admin/marker-store.ts` | Domain service (admin/marker-store) encapsulating Squad War rules, DB queries & cache. | @/lib/supabase/admin |
| `src/features/admin/player-inspect.ts` | Domain service (admin/player-inspect) encapsulating Squad War rules, DB queries & cache. | Dual-Token (A win / AR entry) balance & rules, Room seat booking, Team A/B selection & seat switching, Player freeze, account pause & withdrawal pause toggles, UPI QR top-up / withdrawal processing & proof flow |
| `src/features/admin/staff-quotas.ts` | Domain service (admin/staff-quotas) encapsulating Squad War rules, DB queries & cache. | Super-Admin & Staff-Admin RBAC access control |
| `src/features/admin/user-controls.ts` | Domain service (admin/user-controls) encapsulating Squad War rules, DB queries & cache. | L1 + Cloudflare D1 + Next.js ISR caching, Player freeze, account pause & withdrawal pause toggles |
| `src/features/auth/admin-access.ts` | Domain service (auth/admin-access) encapsulating Squad War rules, DB queries & cache. | Super-Admin & Staff-Admin RBAC access control |
| `src/features/auth/auth-portal.tsx` | Client login & signup UI component (Google OAuth, Email/Password, Turnstile & Password Reset). | Cloudflare Turnstile bot protection & nonce replay guard |
| `src/features/auth/session.ts` | Domain service (auth/session) encapsulating Squad War rules, DB queries & cache. | Super-Admin & Staff-Admin RBAC access control |
| `src/features/notifications/service.ts` | Domain service (notifications/service) encapsulating Squad War rules, DB queries & cache. | @/lib/supabase/server, @/types/database |
| `src/features/results/history.ts` | Domain service (results/history) encapsulating Squad War rules, DB queries & cache. | @/lib/supabase/server, @/types/database |
| `src/features/results/service.ts` | Domain service (results/service) encapsulating Squad War rules, DB queries & cache. | L1 + Cloudflare D1 + Next.js ISR caching, Rolling 7-day winners & daily IST leaderboard standings |
| `src/features/tournaments/pause-state.ts` | Domain service (tournaments/pause-state) encapsulating Squad War rules, DB queries & cache. | L1 + Cloudflare D1 + Next.js ISR caching |
| `src/features/tournaments/player-reports.ts` | Domain service (tournaments/player-reports) encapsulating Squad War rules, DB queries & cache. | Room seat booking, Team A/B selection & seat switching |
| `src/features/tournaments/room-access.ts` | Domain service (tournaments/room-access) encapsulating Squad War rules, DB queries & cache. | Room seat booking, Team A/B selection & seat switching, Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, L1 + Cloudflare D1 + Next.js ISR caching |
| `src/features/tournaments/room-reveal-client.ts` | Domain service (tournaments/room-reveal-client) encapsulating Squad War rules, DB queries & cache. |  |
| `src/features/tournaments/room-seats.ts` | Domain service (tournaments/room-seats) encapsulating Squad War rules, DB queries & cache. | Room seat booking, Team A/B selection & seat switching, L1 + Cloudflare D1 + Next.js ISR caching, UPI QR top-up / withdrawal processing & proof flow |
| `src/features/tournaments/room-secrets.ts` | Domain service (tournaments/room-secrets) encapsulating Squad War rules, DB queries & cache. | Encrypted Custom Room ID & Password reveal |
| `src/features/tournaments/service.ts` | Domain service (tournaments/service) encapsulating Squad War rules, DB queries & cache. | Free Fire UID lookup & multi-key round-robin check, Room seat booking, Team A/B selection & seat switching, Encrypted Custom Room ID & Password reveal, L1 + Cloudflare D1 + Next.js ISR caching |
| `src/features/wallet/referral-deposit-reward.ts` | Domain service (wallet/referral-deposit-reward) encapsulating Squad War rules, DB queries & cache. | Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery, UPI QR top-up / withdrawal processing & proof flow |
| `src/features/wallet/treasury.ts` | Domain service (wallet/treasury) encapsulating Squad War rules, DB queries & cache. | 10,000-token admin reserve pool accounting, Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `src/features/website-editor/defaults.ts` | Domain service (website-editor/defaults) encapsulating Squad War rules, DB queries & cache. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `src/features/website-editor/service.ts` | Domain service (website-editor/service) encapsulating Squad War rules, DB queries & cache. | L1 + Cloudflare D1 + Next.js ISR caching |

## `src/i18n` (5)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/i18n/messages/en.json` | English UI translation dictionary | All user-facing copy for Hero, Nav, Tournaments, Dashboard, Auth & Legal pages. |
| `src/i18n/messages/hi.json` | Hindi UI translation dictionary | Full Hindi localization paired 1:1 with en.json via next-intl. |
| `src/i18n/navigation.ts` | next-intl localization module (navigation) configuring en/hi routes & translations. |  |
| `src/i18n/request.ts` | next-intl localization module (request) configuring en/hi routes & translations. |  |
| `src/i18n/routing.ts` | next-intl localization module (routing) configuring en/hi routes & translations. |  |

## `src/lib` (47)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/lib/auth/ffadmin.ts` | Infrastructure library (auth/ffadmin) shared across middleware, APIs & SSR. | Super-Admin & Staff-Admin RBAC access control |
| `src/lib/auth/mail-otp.ts` | Infrastructure library (auth/mail-otp) shared across middleware, APIs & SSR. | Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard |
| `src/lib/auth/mfa.ts` | Infrastructure library (auth/mfa) shared across middleware, APIs & SSR. | MFA / AAL2 step-up enforcement |
| `src/lib/auth/otp-limits.ts` | Infrastructure library (auth/otp-limits) shared across middleware, APIs & SSR. | Fixed-email 6-digit OTP emails (SMTP/Resend), Distributed rate limiting & Cloudflare D1 tracking |
| `src/lib/auth/profile-lock.ts` | Infrastructure library (auth/profile-lock) shared across middleware, APIs & SSR. | @/lib/supabase/admin |
| `src/lib/cache/retention.ts` | Infrastructure library (cache/retention) shared across middleware, APIs & SSR. | @/lib/supabase/admin, @/lib/cache/tags, @/features/tournaments/service |
| `src/lib/cache/tags.ts` | Infrastructure library (cache/tags) shared across middleware, APIs & SSR. | Rolling 7-day winners & daily IST leaderboard standings |
| `src/lib/cache/user-data.ts` | Infrastructure library (cache/user-data) shared across middleware, APIs & SSR. | L1 + Cloudflare D1 + Next.js ISR caching |
| `src/lib/cloudflare/edge-client.ts` | Infrastructure library (cloudflare/edge-client) shared across middleware, APIs & SSR. | L1 + Cloudflare D1 + Next.js ISR caching, Rolling 7-day winners & daily IST leaderboard standings |
| `src/lib/constants/app-download.ts` | Infrastructure library (constants/app-download) shared across middleware, APIs & SSR. |  |
| `src/lib/freefire/freefire-api.ts` | Infrastructure library (freefire/freefire-api) shared across middleware, APIs & SSR. | Free Fire UID lookup & multi-key round-robin check, L1 + Cloudflare D1 + Next.js ISR caching |
| `src/lib/freefire/profile-lock.ts` | Infrastructure library (freefire/profile-lock) shared across middleware, APIs & SSR. | One-time permanent Free Fire UID/IGN/level account lock |
| `src/lib/freefire/uid-lookup-cache.ts` | Infrastructure library (freefire/uid-lookup-cache) shared across middleware, APIs & SSR. |  |
| `src/lib/freefire/uid-utils.ts` | Infrastructure library (freefire/uid-utils) shared across middleware, APIs & SSR. |  |
| `src/lib/notifications/match-reminders.ts` | Infrastructure library (notifications/match-reminders) shared across middleware, APIs & SSR. | Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery |
| `src/lib/notifications/push-sender.ts` | Infrastructure library (notifications/push-sender) shared across middleware, APIs & SSR. | Automated match reminders & Web Push delivery |
| `src/lib/permissions/roles.ts` | Infrastructure library (permissions/roles) shared across middleware, APIs & SSR. | Super-Admin & Staff-Admin RBAC access control |
| `src/lib/security/cloudflare.ts` | Infrastructure library (security/cloudflare) shared across middleware, APIs & SSR. |  |
| `src/lib/security/csp.ts` | Infrastructure library (security/csp) shared across middleware, APIs & SSR. |  |
| `src/lib/seo/markdown-content.ts` | Infrastructure library (seo/markdown-content) shared across middleware, APIs & SSR. | Dual-Token (A win / AR entry) balance & rules, Room seat booking, Team A/B selection & seat switching, SEO/SXO canonical metadata, JSON-LD & AI crawler headers, UPI QR top-up / withdrawal processing & proof flow (+1 more) |
| `src/lib/seo/metadata.ts` | Infrastructure library (seo/metadata) shared across middleware, APIs & SSR. | SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `src/lib/supabase/admin.ts` | Infrastructure library (supabase/admin) shared across middleware, APIs & SSR. |  |
| `src/lib/supabase/auth-fast.ts` | Infrastructure library (supabase/auth-fast) shared across middleware, APIs & SSR. |  |
| `src/lib/supabase/client.ts` | Infrastructure library (supabase/client) shared across middleware, APIs & SSR. |  |
| `src/lib/supabase/env.ts` | Infrastructure library (supabase/env) shared across middleware, APIs & SSR. |  |
| `src/lib/supabase/middleware.ts` | Infrastructure library (supabase/middleware) shared across middleware, APIs & SSR. |  |
| `src/lib/supabase/public.ts` | Infrastructure library (supabase/public) shared across middleware, APIs & SSR. | L1 + Cloudflare D1 + Next.js ISR caching |
| `src/lib/supabase/server.ts` | Infrastructure library (supabase/server) shared across middleware, APIs & SSR. |  |
| `src/lib/tournaments/br-json-payout.ts` | Infrastructure library (tournaments/br-json-payout) shared across middleware, APIs & SSR. | Room seat booking, Team A/B selection & seat switching |
| `src/lib/tournaments/prize-calculator.ts` | Infrastructure library (tournaments/prize-calculator) shared across middleware, APIs & SSR. | @/types/database |
| `src/lib/tournaments/result-declaration.ts` | Infrastructure library (tournaments/result-declaration) shared across middleware, APIs & SSR. | Passcode-protected (922915) post-award winner/token edits |
| `src/lib/utilities/after-task.ts` | Infrastructure library (utilities/after-task) shared across middleware, APIs & SSR. |  |
| `src/lib/utilities/client-cookies.ts` | Infrastructure library (utilities/client-cookies) shared across middleware, APIs & SSR. |  |
| `src/lib/utilities/cn.ts` | Infrastructure library (utilities/cn) shared across middleware, APIs & SSR. | @/types/database |
| `src/lib/utilities/payment-policy.ts` | Infrastructure library (utilities/payment-policy) shared across middleware, APIs & SSR. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `src/lib/utilities/posters.ts` | Infrastructure library (utilities/posters) shared across middleware, APIs & SSR. |  |
| `src/lib/utilities/rate-limit.ts` | Infrastructure library (utilities/rate-limit) shared across middleware, APIs & SSR. | Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `src/lib/utilities/sanitize.ts` | Infrastructure library (utilities/sanitize) shared across middleware, APIs & SSR. |  |
| `src/lib/utilities/token-security.ts` | Infrastructure library (utilities/token-security) shared across middleware, APIs & SSR. | UPI QR top-up / withdrawal processing & proof flow |
| `src/lib/utilities/turnstile-client.ts` | Infrastructure library (utilities/turnstile-client) shared across middleware, APIs & SSR. | Cloudflare Turnstile bot protection & nonce replay guard, Super-Admin & Staff-Admin RBAC access control |
| `src/lib/utilities/turnstile.ts` | Infrastructure library (utilities/turnstile) shared across middleware, APIs & SSR. | Cloudflare Turnstile bot protection & nonce replay guard |
| `src/lib/utilities/upi.ts` | Infrastructure library (utilities/upi) shared across middleware, APIs & SSR. | UPI QR top-up / withdrawal processing & proof flow |
| `src/lib/utilities/upload-client.ts` | Infrastructure library (utilities/upload-client) shared across middleware, APIs & SSR. | Validated image upload & R2/Supabase media storage |
| `src/lib/utilities/upload-security.ts` | Infrastructure library (utilities/upload-security) shared across middleware, APIs & SSR. |  |
| `src/lib/utilities/username.ts` | Infrastructure library (utilities/username) shared across middleware, APIs & SSR. |  |
| `src/lib/validation/schemas.ts` | Infrastructure library (validation/schemas) shared across middleware, APIs & SSR. | Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal, UPI QR top-up / withdrawal processing & proof flow |
| `src/lib/wallet/history-format.ts` | Infrastructure library (wallet/history-format) shared across middleware, APIs & SSR. | UPI QR top-up / withdrawal processing & proof flow |

## `src/types` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `src/types/database.ts` | TypeScript schema types & strict interfaces mirroring Supabase & API payloads. | Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |

## `supabase` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `supabase/seed.sql` | ArenaX Initial Seed Configuration (Safe Default CMS Configuration Only) Note: Does NOT seed fake production players or fake login credentials. | SQL schema/migration statements |

## `supabase/migrations` (48)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `supabase/migrations/0001_extensions_and_schemas.sql` | ArenaX Migration 0001: Extensions & Private Schemas Ensures cryptographic UUID generation, trigram search indexes, | SQL schema/migration statements |
| `supabase/migrations/0002_core_tables.sql` | ArenaX Migration 0002: Core Tables, Constraints, Triggers & Indexes CREATE OR REPLACE FUNCTION public.set_updated_at() | Free Fire UID lock & profile identity columns, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0003_functions_and_rpcs.sql` | ArenaX Migration 0003: Security Helper Functions, Atomic RPCs, Views & Auth Trigger 1. Role & Account Status Helpers (never reads editable user_metadata) | Free Fire UID lock & profile identity columns, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0004_rls_and_storage.sql` | ArenaX Migration 0004: Row-Level Security Policies & Storage Buckets Enable RLS on every public table | Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0005_match_economy_tickets_and_reminders.sql` | ArenaX Migration 0005: Extended Match Modes, Entry Fee QR, Match Tickets, Game Token Wallet, Withdrawal Requests, 1-Month UPI Ledger & Reminder Support | Free Fire UID lock & profile identity columns, Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0006_withdrawals_player_verify_and_seeded_tournaments.sql` | ArenaX Migration 0006: Withdrawal Rules (>100, multiples of 100, phone + holder name, 2-step Admin Pay confirmation deducting balance only on final Confirm Pay, rejection reason + image), | Free Fire UID lock & profile identity columns, Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds (+1 more) |
| `supabase/migrations/0007_referrals_9_tokens_chat_db_security_and_codes.sql` | ArenaX Migration 0007: 1. 9 Free A Tokens Welcome Bonus + Two-Token Economy (A Tokens = withdrawable, AR Tokens = 5% referral win reward, play-only) | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking |
| `supabase/migrations/0008_wallet_topups_and_upi_qr.sql` | Squad War Migration 0008: 1. Wallet Add Cash -> A Tokens Top-Up Requests (amarmgr229-2@okhdfcbank UPI QR + UTR) | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking |
| `supabase/migrations/0009_security_hardening_rls_and_rpcs.sql` | Squad War Migration 0009: PostgreSQL Function Search-Path, Least-Privilege RPC Grants, Service-Role (/ffadmin + Webhook) Compatibility, Storage MIME/Size Limits & Owner RLS | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds (+1 more) |
| `supabase/migrations/0010_secure_wallet_and_mfa_aal2.sql` | Squad War Migration 0010: 1. Bank-grade Wallet Architecture: reserved_balance + total_spent (non-destructive backfill) | Free Fire UID lock & profile identity columns, Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds (+1 more) |
| `supabase/migrations/0011_dual_token_economy_and_refund_rules.sql` | Squad War Migration 0011: 1. Idempotent Win Reward Crediting (A Tokens for Winner + 5% AR Tokens for Referrer) | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking |
| `supabase/migrations/0012_add_money_9ar_history_and_match_cancel.sql` | Squad War Migration 0012: 1. Strict 12-digit numeric UPI UTR validation in request_wallet_topup | Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, Invite-link referral deposit reward tracking |
| `supabase/migrations/0013_team_vs_team_and_20m_auto_release.sql` | Squad War Migration 0013: 1. Team vs Team (Full-Slot 1-Pay Squad Booking) on tournaments, matches & registrations | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0014_advisor_security_hardening_and_seed_tvt.sql` | Squad War Migration 0014: 1. Drop stale legacy RPC overloads that bypassed >=50 / AAL2 / reserved_balance checks | SQL schema/migration statements |
| `supabase/migrations/0015_match_room_seats_and_clean_rules.sql` | Squad War Migration 0015: 1. Fix literal \n escapes in seeded tournament rules | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0016_rls_initplan_and_fk_indexes.sql` | Migration 0016: Optimize RLS initplan evaluation, security_invoker view, and covering FK indexes Fixes Supabase Performance & Security Advisor lints: | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds (+1 more) |
| `supabase/migrations/0017_security_and_rls_hardening.sql` | Migration 0017: Database security hardening, schema cleanup, and single-permissive RLS refactor Fixes: | SQL schema/migration statements |
| `supabase/migrations/0018_match_custom_room_seats_and_sides.sql` | Squad War Migration 0018: Custom Room Seat & Side (Your Side / Enemy Side) Allocations filled by Admin per Created Match / Tournament | Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0019_admin_user_controls_and_retention.sql` | ArenaX Migration 0019: 6-Digit Unique User Identity Codes, Account Freeze / Pause / Withdraw-Pause Controls & 10-Day Retention Helpers CREATE TABLE IF NOT EXISTS public.user_admin_controls ( | SQL schema/migration statements |
| `supabase/migrations/0020_treasury_10000_hard_cap.sql` | ArenaX Migration 0020: Hard-Cap Treasury Reserve Guard (Fixed 10,000 A Tokens + 10,000 AR Tokens) Prevents any RPC, API race condition, or manual SQL credit from minting above 10,000 A or 10,000 AR circulating supply. | Dual-token ledger, 10k admin pool & atomic balance updates |
| `supabase/migrations/0021_disable_legacy_ffadmin_seed.sql` | Squad War Migration 0021: Disable legacy 0007 database-seeded ffadmin credentials & revoke old DB login RPC. | SQL schema/migration statements |
| `supabase/migrations/0022_security_ledger_reconciliation_and_storage.sql` | Squad War Migration 0022: 1. Shared Distributed Rate Limiter (UNLOGGED table + atomic consume_rate_limit RPC) | Dual-token ledger, 10k admin pool & atomic balance updates |
| `supabase/migrations/0023_database_hardening_and_performance.sql` | Squad War Migration 0023: Database Hardening, Indexing & Query Optimization 1. SQL-side Treasury aggregate RPC (replaces 2000-row JS transfer loop) | Dual-token ledger, 10k admin pool & atomic balance updates, Staff admin & ffadmin RBAC privilege controls |
| `supabase/migrations/0024_allow_cascade_user_delete_on_immutable_ledger.sql` | Squad War Migration 0024: Allow auth.users / profiles ON DELETE CASCADE to purge child ledger rows | SQL schema/migration statements |
| `supabase/migrations/0024_optional_phone_number_withdrawal.sql` | Migration: Make contact phone number optional on token withdrawals (no SMS OTP required) CREATE OR REPLACE FUNCTION public.request_token_withdrawal( | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates |
| `supabase/migrations/0025_admin_delete_tournament_with_conditional_refund.sql` | Squad War Migration 0025: 1. Allow FK ON DELETE SET NULL on token_transactions reference columns while | Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0026_profile_otp_verification_lock.sql` | Squad War Migration 0026: 1. Track server-verified OTP identity lock on public.profiles | Free Fire UID lock & profile identity columns, Invite-link referral deposit reward tracking |
| `supabase/migrations/0027_switch_open_room_seat_and_wallet_only.sql` | Squad War Migration 0027: 1. Include player username in safe public get_tournament_room_seats RPC | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0028_topup_credits_ar_tokens_and_admin_upi.sql` | Squad War Migration 0028: 1. Bought / Add-Money tokens credit AR Tokens ONLY (non-withdrawable play tokens) | Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0029_room_release_timing_and_joined_access.sql` | 0029_room_release_timing_and_joined_access.sql Fixes joined-player room access across quick entries (registrations + team_members), | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0030_player_reports_and_ledger_fix.sql` | 0030_player_reports_and_ledger_fix.sql Adds player_reports table (post-start 10m participant reporting), | Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0031_security_perf_hardening.sql` | 0031_security_perf_hardening.sql Fixes Supabase database performance & security advisors: | SQL schema/migration statements |
| `supabase/migrations/0032_unfixed_uid_48br_team_join_and_per_kill.sql` | 0032_unfixed_uid_48br_team_join_and_per_kill.sql 1. Support flexible 6-15 digit Free Fire UIDs in submit_quick_tournament_entry (removing fixed 10-digit lock) | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0033_referral_first_deposit_8pct_and_staff_quotas.sql` | 0033_referral_first_deposit_8pct_and_staff_quotas.sql 1. Remove +9 AR signup / welcome bonus and signup referral bonus. | Dual-token ledger, 10k admin pool & atomic balance updates, Invite-link referral deposit reward tracking, Staff admin & ffadmin RBAC privilege controls |
| `supabase/migrations/0034_no_refund_after_match_start_delete.sql` | Squad War Migration 0034: Restrict admin_delete_tournament_safe() token refunds strictly to tournaments | Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0035_referral_link_only_5pct_first_deposit.sql` | Squad War Migration 0035: 1. Zero signup / welcome AR bonus (0 AR on direct or referred signup). | Dual-token ledger, 10k admin pool & atomic balance updates, Invite-link referral deposit reward tracking |
| `supabase/migrations/0036_match_tickets_and_immediate_room.sql` | Ensure every approved quick-entry registration receives an active Match Ticket and backfill tickets for existing approved registrations. | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0037_perf_indexes_and_slot_rpc.sql` | Migration 0037: Performance indexes & single-query public tournament slot RPC CREATE INDEX IF NOT EXISTS idx_tournaments_public_start_at | Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds |
| `supabase/migrations/0038_security_audit_hardening.sql` | Migration 0038: Security Audit Hardening 1) Restrict global match room auto-release RPC exclusively to service_role | SQL schema/migration statements |
| `supabase/migrations/0039_security_and_economy_fixes.sql` | Migration 0039: Withdrawal stage-1 enforcement + ledger-consistent refunds, distributed admin session revocation, and fast SQL daily leaderboard RPC | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates |
| `supabase/migrations/0040_email_log_status_and_retry.sql` | Migration 0040: Allow retry-safe payment webhook lifecycle states on email_payment_logs ALTER TABLE public.email_payment_logs | SQL schema/migration statements |
| `supabase/migrations/0041_one_time_ff_uid_lock_and_level.sql` | Squad War Migration 0041: 1. Persist verified Free Fire level (ff_level) on public.profiles | Free Fire UID lock & profile identity columns, Dual-token ledger, 10k admin pool & atomic balance updates, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds (+1 more) |
| `supabase/migrations/0042_weekly_winners_and_7d_history_purge.sql` | 0042_weekly_winners_and_7d_history_purge.sql Retains strictly 1 week (7 calendar IST days) of settled user match & winner history | Dual-token ledger, 10k admin pool & atomic balance updates, Atomic seat booking, switch-seat & cancellation refunds, 7-day rolling winners ranking & auto-purge |
| `supabase/migrations/0043_clean_easy_usernames.sql` | Squad War Migration 0043: 1. Replace raw _uuidhex suffix generation in handle_new_user() with clean, | SQL schema/migration statements |
| `supabase/migrations/20261210_staff_admins_and_ffadmin_fix.sql` | SQUAD WAR: Staff Admin (Sub-Admin) Accounts & Main Admin Login Attempt Fix CREATE EXTENSION IF NOT EXISTS pgcrypto; | Staff admin & ffadmin RBAC privilege controls |
| `supabase/migrations/20261219_sharded_treasury_cap_no_global_lock.sql` | Squad War Migration 20261219: Sharded Treasury 10,000 Hard Cap (No Global Credit Lock) Eliminates the global pg_advisory_xact_lock(720020) and full token_wallets SUM() scan | Dual-token ledger, 10k admin pool & atomic balance updates |
| `supabase/migrations/20261220_budget_10k_pool_and_withdrawn_accounting.sql` | Squad War Migration 20261220: Budget-Pool 10,000 Accounting Remaining out of 10,000 = 10,000 - (Available A + Reserved A) - Total Withdrawn | Withdrawal rules, multiples of 50 & paid transition checks, Dual-token ledger, 10k admin pool & atomic balance updates |
| `supabase/migrations/20261220_fix_withdrawal_amount_multiple_50_check.sql` | Squad War Migration 20261220: Align withdrawal_requests table CHECK constraint with 50 A minimum & multiples of 50 Migration 0006 left CHECK (amount > 100 AND (amount % 100) = 0), rejecting valid 50, 100, and 150 A withdrawals | Withdrawal rules, multiples of 50 & paid transition checks |

## `supabase/tests` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `supabase/tests/rls_security.test.sql` | ArenaX pgTAP Security & RPC Verification Suite Run with: supabase test db (requires pgTAP extension enabled in test DB) | Free Fire UID lock & profile identity columns, Private room credential storage & scheduled release, Atomic seat booking, switch-seat & cancellation refunds |

## `tests/e2e` (1)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `tests/e2e/arenax.spec.ts` | Playwright browser E2E suite verifying live routes, redirects & public SEO accessibility. | Super-Admin & Staff-Admin RBAC access control |

## `tests/unit` (33)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `tests/unit/admin-user-controls-and-retention.test.ts` | Vitest unit & security suite testing Admin 6-Digit User IDs, Profile Controls & 10-Day Cache Retention. | Player freeze, account pause & withdrawal pause toggles |
| `tests/unit/ai-crawlers-and-otp.test.ts` | Vitest unit & security suite testing AI Crawler Permissions & Agentic Markdown Negotiation, OTP & Mail Transport Validation Guards. | Dual-Token (A win / AR entry) balance & rules, Fixed-email 6-digit OTP emails (SMTP/Resend), SEO/SXO canonical metadata, JSON-LD & AI crawler headers, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/app-download-popup-visibility.test.ts` | Vitest unit & security suite testing Bottom app download popup visibility rules. | Super-Admin & Staff-Admin RBAC access control |
| `tests/unit/ar-topup-and-upi.test.ts` | Vitest unit & security suite testing Admin-configured UPI ID & AR-Token QR Flow. | Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/bottleneck-fixes.test.ts` | Vitest unit & security suite testing Squad War Bottleneck Fixes. | Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control, Player freeze, account pause & withdrawal pause toggles |
| `tests/unit/br-json-payout.test.ts` | Vitest unit & security suite testing parseBrPayoutJson. | parseBrPayoutJson |
| `tests/unit/cloudflare-edge-worker.test.ts` | Vitest unit & security suite testing Cloudflare Worker + D1 + R2 configuration and edge bridge. | Distributed rate limiting & Cloudflare D1 tracking, L1 + Cloudflare D1 + Next.js ISR caching, Super-Admin & Staff-Admin RBAC access control, Rolling 7-day winners & daily IST leaderboard standings (+1 more) |
| `tests/unit/cloudflare-security.test.ts` | Vitest unit & security suite testing Cloudflare security & rate limiting. | Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking |
| `tests/unit/delete-refund-policy.test.ts` | Vitest unit & security suite testing Admin tournament deletion conditional refund policy. | Admin tournament deletion conditional refund policy |
| `tests/unit/history-redirect-and-room-sync.test.ts` | Vitest unit & security suite testing Withdrawal history deduplication & concise formatting, Post-login home redirect & immediate room timing. | UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/maintenance-and-stability.test.ts` | Vitest unit & security suite testing Maintenance mode & realtime stability. | Maintenance mode & realtime stability |
| `tests/unit/match-countdown-and-schedule.test.ts` | Vitest unit & security suite testing Match countdown display and admin schedule timezone integrity. | Match countdown HUD & IST start-time scheduler |
| `tests/unit/mobile-bottom-nav.test.ts` | Vitest unit & security suite testing Mobile bottom navigation invariants. | Mobile bottom navigation invariants |
| `tests/unit/one-time-ff-uid-lock.test.ts` | Vitest unit & security suite testing one-time-ff-uid-lock.test. | Free Fire UID lookup & multi-key round-robin check, Room seat booking, Team A/B selection & seat switching, MFA / AAL2 step-up enforcement, Player freeze, account pause & withdrawal pause toggles |
| `tests/unit/otp-lock-and-daily-winners.test.ts` | Vitest unit & security suite testing OTP Lock Guards & Daily Top 3 Winners. | Fixed-email 6-digit OTP emails (SMTP/Resend) |
| `tests/unit/password-reset-fixed-email.test.ts` | Vitest unit & security suite testing POST /api/v1/auth/password-reset/otp fixed email enforcement. | Fixed-email 6-digit OTP emails (SMTP/Resend), Cloudflare Turnstile bot protection & nonce replay guard, Distributed rate limiting & Cloudflare D1 tracking |
| `tests/unit/performance-optimizations.test.ts` | Vitest unit & security suite testing Squad War Performance Optimizations. | Room seat booking, Team A/B selection & seat switching, Fixed-email 6-digit OTP emails (SMTP/Resend), Distributed rate limiting & Cloudflare D1 tracking, L1 + Cloudflare D1 + Next.js ISR caching (+4 more) |
| `tests/unit/prize-calculator.test.ts` | Vitest unit & security suite testing Free Fire Room Slots & 3-5% Owner Margin Recommender. | Free Fire Room Slots & 3-5% Owner Margin Recommender |
| `tests/unit/profile-identity-and-contact.test.ts` | Vitest unit & security suite testing Unique Name-Based Username, Phone Normalization & Contact Locking. | MFA / AAL2 step-up enforcement |
| `tests/unit/room-schedule-and-splits.test.ts` | Vitest unit & security suite testing 49-player BR slots, Side winner splits & Room release schedule. | UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/room-seats-and-upiagent.test.ts` | Vitest unit & security suite testing Room Side Allocation & upiagent HMAC Webhook Verification. | Room seat booking, Team A/B selection & seat switching, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/seat-switch-and-uid10.test.ts` | Vitest unit & security suite testing Unfixed Free Fire UID (8-15 digits) & Atomic Open Seat Switching. | Room seat booking, Team A/B selection & seat switching, Player freeze, account pause & withdrawal pause toggles, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/security-audit-hardening.test.ts` | Vitest unit & security suite testing Security Audit & Hardening Regressions. | Free Fire UID lookup & multi-key round-robin check, One-time permanent Free Fire UID/IGN/level account lock, Super-Admin & Staff-Admin RBAC access control |
| `tests/unit/security-hardening-and-webhook.test.ts` | Vitest unit & security suite testing Trusted Client IP & Shared Rate Key Hashing, Strict Payment Webhook Sender & UTR Rules (+2 more). | Passcode-protected (922915) post-award winner/token edits, Fixed-email 6-digit OTP emails (SMTP/Resend), Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/seo-and-security.test.ts` | Vitest unit & security suite testing Technical SEO & Production Credential Guards. | Passcode-protected (922915) post-award winner/token edits, Super-Admin & Staff-Admin RBAC access control, SEO/SXO canonical metadata, JSON-LD & AI crawler headers |
| `tests/unit/staff-admin-and-freefire-api.test.ts` | Vitest unit & security suite testing Staff Admin & Father Admin Session RBAC, siambhau/FreeFireApi Plugin Integration. | Free Fire UID lookup & multi-key round-robin check, Super-Admin & Staff-Admin RBAC access control |
| `tests/unit/treasury-10k-cap.test.ts` | Vitest unit & security suite testing Fixed 10,000 A & 10,000 AR Token Treasury Cap. | Dual-Token (A win / AR entry) balance & rules, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/ui-and-admin-declaration-rules.test.ts` | Vitest unit & security suite testing UI updates, split layout, and passcode 922915 result edit lock. | Passcode-protected (922915) post-award winner/token edits, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control, UPI QR top-up / withdrawal processing & proof flow |
| `tests/unit/unfixed-uid-48br-and-winners.test.ts` | Vitest unit & security suite testing 48-Player 1/2/4 Team Join, Per-Kill Pool & Match-Scoped Winners. | Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control |
| `tests/unit/username-clean-generation.test.ts` | Vitest unit & security suite testing Clean & Easy Username Assignment. | Clean & Easy Username Assignment |
| `tests/unit/validation-and-security.test.ts` | Vitest unit & security suite testing ArenaX Validation & Security Primitives. | Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal, MFA / AAL2 step-up enforcement, Super-Admin & Staff-Admin RBAC access control (+1 more) |
| `tests/unit/wallet-security.test.ts` | Vitest unit & security suite testing Wallet, Payment, Match Join & Admin Security (17+ Cases). | Dual-Token (A win / AR entry) balance & rules, Room seat booking, Team A/B selection & seat switching, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control (+1 more) |
| `tests/unit/weekly-winners-and-7d-purge.test.ts` | Vitest unit & security suite testing 1-Week Winners Window & Next-Day 7th-Day History Auto-Purge. | 1-Week Winners Window & Next-Day 7th-Day History Auto-Purge |

## `workers/squadwar-edge` (8)

| File | Kya Kam Hai (Job) | Features Controlled |
| --- | --- | --- |
| `workers/squadwar-edge/d1/schema.sql` | Squad War Cloudflare D1 Edge Database Schema (Free Tier: 5 GB storage, 5M row reads/day) Holds fast, temporary & derived edge data while Supabase remains the primary DB for permanent records: | SQL schema/migration statements |
| `workers/squadwar-edge/package.json` | Cloudflare Worker local scripts | Declares Wrangler CLI dev/deploy/typegen scripts for squadwar-edge. |
| `workers/squadwar-edge/setup-d1.sh` | Cloudflare Edge setup script provisioning D1 schema tables and deploying squadwar-edge Worker. | Checks Wrangler auth, executes workers/squadwar-edge/d1/schema.sql remotely & deploys Edge Worker. |
| `workers/squadwar-edge/src/index.ts` | Cloudflare Edge Worker module (index) powered by D1 SQLite & R2 public bucket. | Automated match reminders & Web Push delivery, Distributed rate limiting & Cloudflare D1 tracking, Rolling 7-day winners & daily IST leaderboard standings, Validated image upload & R2/Supabase media storage |
| `workers/squadwar-edge/src/media-key.ts` | Cloudflare Edge Worker module (media-key) powered by D1 SQLite & R2 public bucket. |  |
| `workers/squadwar-edge/tsconfig.json` | Worker TypeScript compiler config | Strict ESNext Cloudflare Workers types matching worker-configuration.d.ts. |
| `workers/squadwar-edge/worker-configuration.d.ts` | Wrangler generated env type definitions | Auto-generated Cloudflare Worker binding types (D1/R2/Secrets). |
| `workers/squadwar-edge/wrangler.jsonc` | Cloudflare Wrangler deployment config | Binds D1 (`EDGE_DB`), R2 (`MEDIA_BUCKET`), 5-min crons & Worker observability. |

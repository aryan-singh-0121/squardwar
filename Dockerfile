# syntax=docker/dockerfile:1

# =============================================================================
# File: Dockerfile
# Kya Kam Hai (Job): Multi-stage Node 22 Alpine container build for Squad War Next.js production server.
# Features Controlled: Installs npm deps, builds .next bundle with public env args, runs non-root user & healthcheck.
# Keeps deployment, automation, CI/CD, and repo hygiene reproducible & secret-free.
# Integrated into Squad War npm scripts, GitHub Actions, Docker & Vercel workflows.
# Modify carefully and run verification before pushing to main.
# =============================================================================

FROM node:22-alpine AS base
WORKDIR /app

# Install dependencies cleanly
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# Build Next.js production app
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Public build-time placeholders (real runtime secrets come from .env.production)
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ARG NEXT_PUBLIC_REAL_INR_ENABLED=false
ARG NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED=false
ARG NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY=false
ARG NEXT_PUBLIC_GSC_VERIFICATION_TOKEN

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Minimal production runner
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/package-lock.json ./package-lock.json
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder /app/next.config.ts ./next.config.ts

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null 2>&1 || exit 1'

CMD ["npm", "run", "start"]

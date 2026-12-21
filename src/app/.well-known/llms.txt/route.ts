/**
 * File: src/app/.well-known/llms.txt/route.ts
 * Purpose: Next.js special App Router route/metadata handler (route.ts).
 * Exports: dynamic, GET, HEAD.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export const dynamic = 'force-dynamic';
export { GET, HEAD } from '@/app/llms.txt/route';

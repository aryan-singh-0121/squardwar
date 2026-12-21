/**
 * File: src/lib/constants/app-download.ts
 * Purpose: Core library utility (constants) providing security, caching, external API, or validation primitives.
 * Exports: SQUADWAR_APK_DOWNLOAD_URL.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Existing note: Official Squad War Android APK direct download endpoint. Resolves to the lates...
 */

export const SQUADWAR_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL?.trim() ||
  'https://squardwar-downloadapk.lovable.app/api/public/download/latest';

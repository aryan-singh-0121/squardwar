/**
 * File: src/app/[locale]/settings/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: SettingsLoading.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function SettingsLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#0B101C]" />
      <div className="h-56 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}

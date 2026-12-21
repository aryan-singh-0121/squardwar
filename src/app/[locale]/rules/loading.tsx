/**
 * File: src/app/[locale]/rules/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: RulesLoading.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function RulesLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#0B101C]" />
      <div className="h-44 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
      <div className="h-44 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}

/**
 * File: src/app/[locale]/admin/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: AdminRouteLoading.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function AdminRouteLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-lg bg-slate-800/80" />
          <div className="h-4 w-80 max-w-full rounded bg-slate-800/60" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-lg bg-slate-800/80" />
          <div className="h-9 w-28 rounded-lg bg-slate-800/60" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="h-24 rounded-2xl border border-slate-800 bg-slate-900/60 p-4" />
        ))}
      </div>

      <div className="h-64 rounded-2xl border border-slate-800 bg-slate-900/50 p-5" />
    </div>
  );
}

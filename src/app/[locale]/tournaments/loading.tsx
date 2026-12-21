/**
 * File: src/app/[locale]/tournaments/loading.tsx
 * Kya Kam Hai (Job): App Router metadata/PWA/auth route handler (loading).
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TournamentsLoadingSkeleton.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

export default function TournamentsLoadingSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8 animate-pulse">
      <div className="h-36 rounded-2xl border border-white/10 bg-white/[0.03]" />
      <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <div className="h-80 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-80 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-80 rounded-2xl border border-white/10 bg-white/[0.03]" />
      </div>
    </div>
  );
}

/**
 * File: src/app/[locale]/tournaments/[slug]/loading.tsx
 * Kya Kam Hai (Job): App Router metadata/PWA/auth route handler (loading).
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TournamentDetailLoading.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

export default function TournamentDetailLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="h-52 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}

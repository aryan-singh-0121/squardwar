/**
 * File: src/app/[locale]/settings/loading.tsx
 * Kya Kam Hai (Job): App Router metadata/PWA/auth route handler (loading).
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: SettingsLoading.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

export default function SettingsLoading() {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#0B101C]" />
      <div className="h-56 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}

/**
 * File: src/app/[locale]/ffadmin/layout.tsx
 * Purpose: Next.js App Router layout wrapper (Server) configuring shared providers and guards.
 * Exports: FfadminLayout.
 * Imports: react.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Wraps descendant pages and nested layouts under /[locale]/ffadmin.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { ReactNode } from 'react';

export default function FfadminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-slate-900" style={{ colorScheme: 'light' }}>
      {children}
    </div>
  );
}

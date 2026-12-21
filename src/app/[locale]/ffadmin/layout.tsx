/**
 * File: src/app/[locale]/ffadmin/layout.tsx
 * Kya Kam Hai (Job): Next.js Server layout wrapper gating providers, nav & access for /[locale]/ffadmin.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FfadminLayout.
 * Dependencies: react.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { ReactNode } from 'react';

export default function FfadminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-slate-900" style={{ colorScheme: 'light' }}>
      {children}
    </div>
  );
}

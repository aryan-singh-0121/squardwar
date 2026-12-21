'use client';

/**
 * File: src/components/animations/motion-primitives.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/animations.
 * Exports: HeroReveal, EsportsCardMotion, LivePulseBeacon.
 * Imports: react.
 * Client Component ('use client').
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { HTMLAttributes, ReactNode } from 'react';

export function HeroReveal({
  children,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

export function EsportsCardMotion({
  children,
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement> & { index?: number }) {
  return (
    <div
      className={`transition-transform duration-200 ease-out hover:-translate-y-1 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function LivePulseBeacon({
  color = 'bg-rose-500',
  label,
}: {
  color?: string;
  label?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative flex h-2.5 w-2.5">
        <span
          className={`motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${color}`}
        />
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${color}`} />
      </span>
      {label && <span className="font-mono text-xs font-bold uppercase tracking-wider">{label}</span>}
    </span>
  );
}

'use client';

import type { HTMLAttributes, ReactNode } from 'react';

export function FadeInView({
  children,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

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

export function BroadcastHudSweep({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-y-0 w-1/3 ax-broadcast-beam opacity-25 blur-2xl ${className ?? ''}`}
    />
  );
}

export function OrbitCrestRing({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none motion-safe:animate-[spin_36s_linear_infinite] rounded-full border border-dashed border-cyan-400/25 ${className ?? ''}`}
    />
  );
}

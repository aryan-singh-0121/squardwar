'use client';

import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import type { ReactNode } from 'react';

export function FadeInView({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 1, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function HeroReveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 1, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function EsportsCardMotion({
  children,
  index = 0,
  className,
  ...props
}: HTMLMotionProps<'div'> & { index?: number }) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children as ReactNode}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 1, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -5, transition: { duration: 0.2 } }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.04, 0.2), ease: [0.22, 1, 0.36, 1] }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function LivePulseBeacon({
  color = 'bg-rose-500',
  label,
}: {
  color?: string;
  label?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative flex h-2.5 w-2.5">
        {!reduced && (
          <motion.span
            animate={{ scale: [1, 2.2], opacity: [0.75, 0] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
            className={`absolute inline-flex h-full w-full rounded-full ${color}`}
          />
        )}
        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${color}`} />
      </span>
      {label && <span className="font-mono text-xs font-bold uppercase tracking-wider">{label}</span>}
    </span>
  );
}

export function BroadcastHudSweep({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  if (reduced) return null;

  return (
    <motion.div
      aria-hidden="true"
      initial={{ x: '-35%', opacity: 0 }}
      animate={{ x: '135%', opacity: [0, 0.45, 0] }}
      transition={{ duration: 6, repeat: Infinity, repeatDelay: 4, ease: 'easeInOut' }}
      className={`pointer-events-none absolute inset-y-0 w-1/3 ax-broadcast-beam blur-2xl ${className ?? ''}`}
    />
  );
}

export function OrbitCrestRing({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  if (reduced) return null;

  return (
    <motion.div
      aria-hidden="true"
      animate={{ rotate: 360 }}
      transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
      className={`pointer-events-none rounded-full border border-dashed border-cyan-400/25 ${className ?? ''}`}
    />
  );
}

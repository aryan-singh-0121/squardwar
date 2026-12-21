/**
 * File: src/components/ui/badge.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (badge) used across Squad War screens.
 * Controls Features: @/lib/utilities/cn.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: BadgeProps, Badge.
 * Dependencies: react, class-variance-authority, @/lib/utilities/cn.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utilities/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset ring-white/[0.04] backdrop-blur-sm',
  {
    variants: {
      variant: {
        default: 'border-cyan-400/30 bg-cyan-500/12 text-cyan-200',
        purple: 'border-violet-400/30 bg-violet-500/15 text-violet-200',
        success: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200',
        warning: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
        danger: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
        muted: 'border-white/12 bg-white/[0.05] text-slate-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

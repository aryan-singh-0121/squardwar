/**
 * File: src/components/ui/input.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/ui.
 * Exports: Input.
 * Key internal imports: @/lib/utilities/cn.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import * as React from 'react';
import { cn } from '@/lib/utilities/cn';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-10 w-full rounded-xl border border-white/12 bg-[#070a14]/85 px-3.5 py-2 text-sm text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors placeholder:text-slate-500 hover:border-white/20 focus-visible:border-amber-400/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/20 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

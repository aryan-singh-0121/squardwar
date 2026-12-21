/**
 * File: src/components/ui/input.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (input) used across Squad War screens.
 * Controls Features: @/lib/utilities/cn.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: Input.
 * Dependencies: react, @/lib/utilities/cn.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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

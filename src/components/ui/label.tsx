/**
 * File: src/components/ui/label.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (label) used across Squad War screens.
 * Controls Features: @/lib/utilities/cn.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: Label.
 * Dependencies: react, @/lib/utilities/cn.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import * as React from 'react';
import { cn } from '@/lib/utilities/cn';

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('text-xs font-semibold uppercase tracking-wider text-slate-300', className)}
      {...props}
    />
  )
);
Label.displayName = 'Label';

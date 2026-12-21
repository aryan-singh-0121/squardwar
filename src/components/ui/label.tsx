/**
 * File: src/components/ui/label.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/ui.
 * Exports: Label.
 * Key internal imports: @/lib/utilities/cn.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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

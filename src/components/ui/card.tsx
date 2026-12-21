/**
 * File: src/components/ui/card.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (card) used across Squad War screens.
 * Controls Features: @/lib/utilities/cn.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: Card, CardHeader, CardTitle, CardDescription, CardContent.
 * Dependencies: react, @/lib/utilities/cn.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import * as React from 'react';
import { cn } from '@/lib/utilities/cn';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'ax-glass-card rounded-2xl text-slate-100 transition-all duration-200',
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col space-y-1.5 p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn('font-display text-xl font-bold tracking-wide text-white', className)} {...props} />
  );
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-slate-400', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 pt-0', className)} {...props} />;
}

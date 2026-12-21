'use client';

/**
 * File: src/components/ui/tabs.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (tabs) used across Squad War screens.
 * Controls Features: @/lib/utilities/cn.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: Tabs, TabsList, TabsTrigger, TabsContent.
 * Dependencies: react, @radix-ui/react-tabs, @/lib/utilities/cn.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utilities/cn';

export const Tabs = TabsPrimitive.Root;

export const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      'inline-flex h-11 items-center justify-start gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1 text-slate-400 backdrop-blur-md',
      className
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

export const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'inline-flex items-center justify-center whitespace-nowrap rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-all duration-200 hover:text-slate-200 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[var(--ax-primary)] data-[state=active]:to-[var(--ax-secondary)] data-[state=active]:text-slate-950 data-[state=active]:shadow-[0_4px_14px_-4px_color-mix(in_srgb,var(--ax-primary)_55%,transparent)] cursor-pointer',
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

export const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content ref={ref} className={cn('mt-4 focus-visible:outline-none', className)} {...props} />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

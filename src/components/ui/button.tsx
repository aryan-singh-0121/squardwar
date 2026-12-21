/**
 * File: src/components/ui/button.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (button) used across Squad War screens.
 * Controls Features: @/lib/utilities/cn.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ButtonProps, Button.
 * Dependencies: react, @radix-ui/react-slot, class-variance-authority, @/lib/utilities/cn.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utilities/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-100 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ax-primary)]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070911] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-r from-[var(--ax-primary)] to-[var(--ax-secondary)] text-slate-950 font-semibold shadow-[0_8px_24px_-8px_color-mix(in_srgb,var(--ax-primary)_60%,transparent),inset_0_1px_0_rgba(255,255,255,0.45)] hover:brightness-110 hover:-translate-y-[1px] active:scale-[0.98]',
        outline:
          'border border-white/14 bg-white/[0.04] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md hover:border-sky-400/50 hover:bg-white/[0.08] hover:text-white active:scale-[0.99]',
        secondary:
          'bg-slate-800/85 text-slate-100 border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-slate-700/85 hover:border-white/20',
        ghost: 'text-slate-300 hover:bg-white/[0.07] hover:text-white',
        destructive:
          'bg-gradient-to-r from-rose-600 to-red-500 text-white shadow-[0_6px_20px_-6px_rgba(244,63,94,0.55)] hover:brightness-110 active:scale-[0.98]',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8.5 rounded-lg px-3 text-xs',
        lg: 'h-12 rounded-xl px-6 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

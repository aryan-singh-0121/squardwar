'use client';

/**
 * File: src/components/ui/app-toaster.tsx
 * Kya Kam Hai (Job): Renders the global Sonner notification toaster with dark-glass esports styling, semantic icon badges, and an inline right-aligned close button.
 * Controls Features: Error, success, warning, and info toast popups across desktop and mobile safe areas without overlapping close icons.
 * Security & Parity: Preserves toast visibility, duration, keyboard dismissal, and accessibility without blocking UI interaction.
 * Exports: AppToaster.
 * Dependencies: sonner, lucide-react.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { Toaster } from 'sonner';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export function AppToaster() {
  return (
    <Toaster
      position="top-center"
      closeButton
      visibleToasts={3}
      duration={4800}
      gap={10}
      offset="max(env(safe-area-inset-top, 12px), 14px)"
      mobileOffset={{ top: 'max(env(safe-area-inset-top, 14px), 14px)', left: 12, right: 12 }}
      icons={{
        success: (
          <span className="ax-toast-icon ax-toast-icon-success" aria-hidden="true">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        ),
        error: (
          <span className="ax-toast-icon ax-toast-icon-error" aria-hidden="true">
            <AlertCircle className="h-4 w-4" />
          </span>
        ),
        warning: (
          <span className="ax-toast-icon ax-toast-icon-warning" aria-hidden="true">
            <AlertTriangle className="h-4 w-4" />
          </span>
        ),
        info: (
          <span className="ax-toast-icon ax-toast-icon-info" aria-hidden="true">
            <Info className="h-4 w-4" />
          </span>
        ),
        close: <X className="h-3.5 w-3.5" aria-hidden="true" />,
      }}
      toastOptions={{
        classNames: {
          toast: 'ax-toast',
          title: 'ax-toast-title',
          description: 'ax-toast-description',
          error: 'ax-toast-error',
          success: 'ax-toast-success',
          warning: 'ax-toast-warning',
          info: 'ax-toast-info',
          closeButton: 'ax-toast-close',
        },
      }}
    />
  );
}

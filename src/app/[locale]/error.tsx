'use client';

/**
 * File: src/app/[locale]/error.tsx
 * Purpose: Next.js special App Router route/metadata handler (error.tsx).
 * Exports: LocaleErrorBoundary.
 * Key internal imports: @/i18n/navigation, @/components/ui/button.
 * Client Component ('use client') | Hooks: useEffect.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useEffect } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

export default function LocaleErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Squad War route error:', error);
    }
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <div className="ax-ff-frame w-full rounded-2xl border border-amber-400/35 bg-[#090d1a]/95 p-8 shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="font-display text-2xl font-bold text-white">
          Temporary Page Glitch
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          Something unexpected interrupted this view. Tap Retry below to recover immediately.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button type="button" onClick={reset} className="ax-ff-btn-gold border-0">
            <RefreshCw className="h-4 w-4" />
            <span>Retry Page</span>
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/">
              <Home className="h-4 w-4" />
              <span>Go Home</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

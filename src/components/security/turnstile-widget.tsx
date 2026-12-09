'use client';

import { useEffect, useId, useRef } from 'react';
import { ShieldCheck } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          action?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const SCRIPT_ID = 'cf-turnstile-api-script';

export function TurnstileWidget({
  action = 'squadwar_auth',
  size = 'normal',
  resetKey = 0,
  onToken,
}: {
  action?: string;
  size?: 'normal' | 'compact' | 'flexible';
  resetKey?: number;
  onToken: (token: string) => void;
}) {
  const siteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY?.trim() ||
    '';

  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);

  const reactId = useId();

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey) return;

    const mountWidget = () => {
      if (!containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore stale widget handle
        }
        widgetIdRef.current = null;
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'dark',
        size,
        action,
        callback: (token: string) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(''),
        'error-callback': () => onTokenRef.current(''),
      });
    };

    if (window.turnstile) {
      mountWidget();
      return () => {
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore unmount cleanup
          }
          widgetIdRef.current = null;
        }
      };
    }

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', mountWidget);
      return () => {
        existing.removeEventListener('load', mountWidget);
      };
    }

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', mountWidget);
    document.head.appendChild(script);
    return () => {
      script.removeEventListener('load', mountWidget);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, size]);

  useEffect(() => {
    if (!siteKey || !resetKey || !widgetIdRef.current || !window.turnstile) return;
    try {
      window.turnstile.reset(widgetIdRef.current);
      onTokenRef.current('');
    } catch {
      // Ignore widget reset errors
    }
  }, [siteKey, resetKey]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className="my-1.5 space-y-0.5">
      <div className="h-[52px] overflow-hidden">
        <div className="origin-top-left scale-[0.78]">
          <div ref={containerRef} id={`cf-turnstile-${reactId.replace(/:/g, '')}`} />
        </div>
      </div>
      <p className="flex items-center gap-1 text-[10px] text-slate-400">
        <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-400" />
        <span>Verified once per device (24h cookie)</span>
      </p>
    </div>
  );
}

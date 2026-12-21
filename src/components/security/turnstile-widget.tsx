'use client';

/**
 * File: src/components/security/turnstile-widget.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (turnstile-widget) used across Squad War screens.
 * Controls Features: Cloudflare Turnstile bot protection & nonce replay guard.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TurnstileWidget.
 * Dependencies: react, lucide-react.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';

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
          'timeout-callback'?: () => void;
          'error-callback'?: (errorCode?: string) => void;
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
  theme = 'dark',
  resetKey = 0,
  onToken,
}: {
  action?: string;
  size?: 'normal' | 'compact' | 'flexible';
  theme?: 'light' | 'dark' | 'auto';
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
  const [widgetError, setWidgetError] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [scriptReloadNonce, setScriptReloadNonce] = useState(0);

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
        theme,
        size,
        action,
        callback: (token: string) => {
          setWidgetError(false);
          setErrorCode(null);
          onTokenRef.current(token);
        },
        'expired-callback': () => onTokenRef.current(''),
        'timeout-callback': () => {
          setWidgetError(true);
          onTokenRef.current('');
        },
        'error-callback': (code?: string) => {
          setWidgetError(true);
          setErrorCode(code ? String(code) : null);
          onTokenRef.current('');
        },
      });
    };

    const handleScriptError = () => {
      setWidgetError(true);
      setErrorCode('network');
      onTokenRef.current('');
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
    if (existing && existing.dataset.loadFailed !== '1') {
      existing.addEventListener('load', mountWidget);
      existing.addEventListener('error', handleScriptError);
      return () => {
        existing.removeEventListener('load', mountWidget);
        existing.removeEventListener('error', handleScriptError);
      };
    }
    if (existing) {
      existing.remove();
    }

    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    const onLoad = () => {
      script.dataset.loaded = '1';
      mountWidget();
    };
    const onError = () => {
      script.dataset.loadFailed = '1';
      handleScriptError();
    };
    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);
    document.head.appendChild(script);
    return () => {
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore unmount cleanup
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, action, size, theme, scriptReloadNonce]);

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
    <div
      className="my-1.5 space-y-1"
      style={theme === 'light' ? { colorScheme: 'light' } : undefined}
    >
      <div className="min-h-[54px]">
        <div className="origin-top-left scale-[0.88] sm:scale-[0.94]">
          <div ref={containerRef} id={`cf-turnstile-${reactId.replace(/:/g, '')}`} />
        </div>
      </div>
      {widgetError && (
        <div
          className={`flex items-center justify-between gap-2 text-[10px] ${
            theme === 'light' ? 'text-amber-700' : 'text-amber-300'
          }`}
        >
          <span className="flex items-center gap-1">
            <ShieldCheck className="h-3 w-3 shrink-0" />
            <span>
              Verification check paused{errorCode ? ` (${errorCode})` : ''} — click Retry
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setWidgetError(false);
              setErrorCode(null);
              if (widgetIdRef.current && window.turnstile) {
                try {
                  window.turnstile.reset(widgetIdRef.current);
                  return;
                } catch {
                  // Fall through to full script/widget reload
                }
              }
              const staleScript = document.getElementById(SCRIPT_ID);
              if (staleScript && !window.turnstile) {
                staleScript.remove();
              }
              setScriptReloadNonce((prev) => prev + 1);
            }}
            className={`inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline ${
              theme === 'light' ? 'text-amber-800' : 'text-amber-200'
            }`}
          >
            <RefreshCw className="h-2.5 w-2.5" /> Retry
          </button>
        </div>
      )}
    </div>
  );
}

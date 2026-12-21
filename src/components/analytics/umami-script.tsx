/**
 * File: src/components/analytics/umami-script.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/analytics.
 * Exports: UmamiAnalyticsScript.
 * Imports: next/script.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import Script from 'next/script';

/**
 * Privacy-first Umami Analytics loader (cookie-free, GDPR-friendly).
 * Mounts only when NEXT_PUBLIC_UMAMI_WEBSITE_ID and NEXT_PUBLIC_UMAMI_SCRIPT_URL
 * are explicitly configured, avoiding unused third-party requests otherwise.
 */
export function UmamiAnalyticsScript() {
  const websiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID?.trim();
  const scriptUrl = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim();

  if (!websiteId || !scriptUrl) {
    return null;
  }

  return (
    <Script
      src={scriptUrl}
      data-website-id={websiteId}
      strategy="afterInteractive"
    />
  );
}

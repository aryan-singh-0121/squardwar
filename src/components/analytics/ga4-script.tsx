/**
 * File: src/components/analytics/ga4-script.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/analytics.
 * Exports: Ga4AnalyticsScript.
 * APIs: /api/v1/analytics/ga4-init.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import Script from 'next/script';

const GA4_ID_RE = /^G-[A-Z0-9]+$/;

/**
 * Optional Google Analytics 4 loader.
 * Renders only when NEXT_PUBLIC_GA4_MEASUREMENT_ID is set to a valid GA4 ID (G-XXXXXXXXXX).
 */
export function Ga4AnalyticsScript() {
  const measurementId = process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim();
  if (!measurementId || !GA4_ID_RE.test(measurementId)) {
    return null;
  }

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${measurementId}`}
        strategy="afterInteractive"
      />
      <Script
        src={`/api/v1/analytics/ga4-init?id=${encodeURIComponent(measurementId)}`}
        strategy="afterInteractive"
      />
    </>
  );
}

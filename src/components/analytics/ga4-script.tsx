/**
 * File: src/components/analytics/ga4-script.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (ga4-script) used across Squad War screens.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: Ga4AnalyticsScript.
 * Endpoints: /api/v1/analytics/ga4-init.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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

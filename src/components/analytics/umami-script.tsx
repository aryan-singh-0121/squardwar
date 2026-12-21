/**
 * File: src/components/analytics/umami-script.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (umami-script) used across Squad War screens.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: UmamiAnalyticsScript.
 * Dependencies: next/script.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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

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
      <Script id="squad-war-ga4-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${measurementId}',{anonymize_ip:true});`}
      </Script>
    </>
  );
}

/**
 * File: src/components/seo/json-ld.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/seo.
 * Exports: JsonLd.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJson }}
    />
  );
}

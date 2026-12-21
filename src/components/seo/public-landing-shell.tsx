/**
 * File: src/components/seo/public-landing-shell.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/seo.
 * Exports: SeoBreadcrumbItem, SeoSectionBlock, PublicSeoLandingShell.
 * JSON-LD: BreadcrumbList, ListItem.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { JsonLd } from '@/components/seo/json-ld';
import { getSiteUrl } from '@/lib/seo/metadata';
import { Badge } from '@/components/ui/badge';

export interface SeoBreadcrumbItem {
  label: string;
  href?: string;
}

export interface SeoSectionBlock {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export function PublicSeoLandingShell({
  locale,
  pathname,
  badge,
  title,
  intro,
  breadcrumbs,
  sections,
  extraSchemas = [],
  children,
}: {
  locale: string;
  pathname: string;
  badge: string;
  title: string;
  intro: string;
  breadcrumbs: SeoBreadcrumbItem[];
  sections: SeoSectionBlock[];
  extraSchemas?: Array<Record<string, unknown>>;
  children?: ReactNode;
}) {
  const siteUrl = getSiteUrl();
  const safeLocale = locale === 'hi' ? 'hi' : 'en';

  const breadcrumbSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((b, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: b.label,
      item: b.href
        ? `${siteUrl}/${safeLocale}${b.href === '/' ? '' : b.href}`
        : `${siteUrl}/${safeLocale}${pathname}`,
    })),
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <JsonLd data={[breadcrumbSchema, ...extraSchemas]} />

      <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
        {breadcrumbs.map((crumb, idx) => (
          <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-600" />}
            {crumb.href ? (
              <Link href={crumb.href} className="hover:text-cyan-300">
                {crumb.label}
              </Link>
            ) : (
              <span className="font-medium text-slate-200">{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>

      <header className="mb-8 rounded-2xl border border-white/10 bg-[#0b1020]/90 p-6 sm:p-8">
        <Badge variant="warning" className="mb-3">
          {badge}
        </Badge>
        <h1 className="font-display text-3xl font-black tracking-tight text-white sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300 sm:text-base">
          {intro}
        </p>
      </header>

      {children}

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {sections.map((section) => (
          <section
            key={section.heading}
            className="rounded-2xl border border-slate-800/90 bg-slate-950/75 p-6"
          >
            <h2 className="font-display text-xl font-bold text-white">{section.heading}</h2>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-300">
              {section.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
                  {section.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ))}
      </div>

      <aside className="mt-10 rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-6">
        <h2 className="font-display text-lg font-bold text-cyan-200">
          Explore Squad War Resources
        </h2>
        <div className="mt-3 flex flex-wrap gap-2.5 text-xs font-semibold">
          <Link href="/tournaments" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            All Free Fire Tournaments
          </Link>
          <Link href="/solo-tournaments" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            Solo Tournaments
          </Link>
          <Link href="/duo-tournaments" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            Duo Tournaments
          </Link>
          <Link href="/squad-tournaments" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            Squad Tournaments
          </Link>
          <Link href="/how-to-join" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            How to Join
          </Link>
          <Link href="/rules" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            Rules &amp; Fair Play
          </Link>
          <Link href="/faq" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            FAQs
          </Link>
          <Link href="/about" className="rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-slate-200 hover:border-amber-400/50">
            About Squad War
          </Link>
        </div>
      </aside>
    </div>
  );
}

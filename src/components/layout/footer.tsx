import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { SiteSettings } from '@/types/database';
import { pickLocalized } from '@/lib/utilities/cn';
import { Mail, ExternalLink, ShieldCheck, Globe, Download } from 'lucide-react';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
import { SquadWarLogo } from './brand-logo';

export async function Footer({ settings }: { settings: SiteSettings }) {
  const locale = await getLocale();
  const tNav = await getTranslations('nav');

  const tagline = pickLocalized(locale, settings.footer_config.taglineEn, settings.footer_config.taglineHi);
  const disclaimer = pickLocalized(
    locale,
    settings.footer_config.disclaimerEn,
    settings.footer_config.disclaimerHi
  );

  return (
    <footer className="relative border-t border-white/[0.08] bg-[#050811]/95 text-slate-300 backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent"
      />
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-24 sm:px-6 lg:px-8 lg:pb-12">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="space-y-4 md:col-span-5">
            <SquadWarLogo siteName={settings.site_name} customLogoUrl={settings.logo_url} />
            <p className="text-sm font-medium text-amber-200">{tagline}</p>
            <p className="max-w-md text-xs leading-relaxed text-slate-400">{disclaimer}</p>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <span>Arena &amp; Matchmaking Systems Operational</span>
            </div>
          </div>

          <div className="md:col-span-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-widest text-white">
              Arenas &amp; Ranks
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-slate-400">
              <li>
                <Link href="/tournaments" className="transition hover:text-amber-200">
                  {tNav('tournaments')}
                </Link>
              </li>
              <li>
                <Link href="/solo-tournaments" className="transition hover:text-amber-200">
                  Solo Lobbies
                </Link>
              </li>
              <li>
                <Link href="/duo-tournaments" className="transition hover:text-amber-200">
                  Duo Lobbies
                </Link>
              </li>
              <li>
                <Link href="/squad-tournaments" className="transition hover:text-amber-200">
                  Squad 4v4 Lobbies
                </Link>
              </li>
              <li>
                <Link href="/leaderboard" className="transition hover:text-amber-200">
                  {tNav('leaderboard')}
                </Link>
              </li>
              <li>
                <Link href="/winners" className="transition hover:text-amber-200">
                  {tNav('winners')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-widest text-white">
              Guides &amp; Policy
            </h3>
            <ul className="mt-3.5 space-y-2.5 text-sm text-slate-400">
              <li>
                <Link href="/how-to-join" className="transition hover:text-amber-200">
                  How to Join
                </Link>
              </li>
              <li>
                <Link href="/about" className="transition hover:text-amber-200">
                  About Squad War
                </Link>
              </li>
              <li>
                <Link href="/faq" className="transition hover:text-amber-200">
                  FAQs
                </Link>
              </li>
              <li>
                <Link href="/rules" className="transition hover:text-amber-200">
                  {tNav('rules')}
                </Link>
              </li>
              <li>
                <Link href="/contact" className="transition hover:text-amber-200">
                  {tNav('contact')}
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h3 className="font-display text-xs font-bold uppercase tracking-widest text-white">
              Support &amp; Community
            </h3>
            <div className="mt-3.5 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-xs text-slate-400">
              <a
                href={`mailto:${settings.contact_config.supportEmail}`}
                className="flex items-center gap-2 text-slate-200 transition hover:text-amber-300"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">{settings.contact_config.supportEmail}</span>
              </a>
              <p className="flex items-center gap-2 text-[11px]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span className="truncate">Grievance: {settings.contact_config.grievanceEmail}</span>
              </p>
              <div className="border-t border-white/[0.08] pt-2.5">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Official Squad War Channels
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(settings.social_config).map(([name, url]) =>
                    url ? (
                      <a
                        key={name}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium capitalize text-slate-200 transition hover:border-amber-400/50 hover:bg-amber-400/10 hover:text-white"
                      >
                        <Globe className="h-3 w-3 text-cyan-400" />
                        <span>{name}</span>
                        <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                      </a>
                    ) : null
                  )}
                </div>
              </div>
              <a
                href={SQUADWAR_APK_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 to-amber-500/10 px-3 py-2.5 text-xs font-bold text-white transition hover:border-cyan-300/70 hover:brightness-110"
              >
                <span className="flex items-center gap-2">
                  <Download className="h-4 w-4 text-cyan-300" />
                  <span>Download Android App (APK)</span>
                </span>
                <ExternalLink className="h-3.5 w-3.5 text-amber-300" />
              </a>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/[0.08] pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} {settings.site_name}. Independent Esports Platform.</p>
          <div className="flex flex-wrap gap-5">
            <Link href="/terms" className="transition hover:text-white">
              Terms
            </Link>
            <Link href="/privacy-policy" className="transition hover:text-white">
              Privacy
            </Link>
            <Link href="/faq" className="transition hover:text-white">
              FAQs
            </Link>
            <Link href="/licenses" className="transition hover:text-white">
              Licenses & Security
            </Link>
            <Link href="/contact" className="transition hover:text-white">
              Grievance Desk
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

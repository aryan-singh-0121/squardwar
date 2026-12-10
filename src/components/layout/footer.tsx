import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { SiteSettings } from '@/types/database';
import { pickLocalized } from '@/lib/utilities/cn';
import { Mail, ExternalLink } from 'lucide-react';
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
    <footer className="border-t border-slate-800/80 bg-[#050811] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <SquadWarLogo siteName={settings.site_name} customLogoUrl={settings.logo_url} />
            <p className="mt-3 text-sm font-medium text-cyan-300">{tagline}</p>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-400">{disclaimer}</p>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
              Platform
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>
                <Link href="/tournaments" className="hover:text-cyan-300">
                  {tNav('tournaments')}
                </Link>
              </li>
              <li>
                <Link href="/solo-tournaments" className="hover:text-cyan-300">
                  Solo Lobbies
                </Link>
              </li>
              <li>
                <Link href="/duo-tournaments" className="hover:text-cyan-300">
                  Duo Lobbies
                </Link>
              </li>
              <li>
                <Link href="/squad-tournaments" className="hover:text-cyan-300">
                  Squad 4v4 Lobbies
                </Link>
              </li>
              <li>
                <Link href="/how-to-join" className="hover:text-cyan-300">
                  How to Join
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-cyan-300">
                  About Squad War
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-cyan-300">
                  FAQs
                </Link>
              </li>
              <li>
                <Link href="/leaderboard" className="hover:text-cyan-300">
                  {tNav('leaderboard')}
                </Link>
              </li>
              <li>
                <Link href="/winners" className="hover:text-cyan-300">
                  {tNav('winners')}
                </Link>
              </li>
              <li>
                <Link href="/rules" className="hover:text-cyan-300">
                  {tNav('rules')}
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-cyan-300">
                  {tNav('contact')}
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
              Support & Community
            </h3>
            <div className="mt-3 space-y-2 text-xs text-slate-400">
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-cyan-400" />
                <span>{settings.contact_config.supportEmail}</span>
              </p>
              <p>
                Grievance: <span className="text-slate-200">{settings.contact_config.grievanceEmail}</span>
              </p>
              <p className="pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Official Squad War Channels
              </p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(settings.social_config).map(([name, url]) =>
                  url ? (
                    <a
                      key={name}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs capitalize text-slate-300 hover:border-cyan-400/50 hover:text-white"
                    >
                      <span>{name}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-800/80 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>© {new Date().getFullYear()} {settings.site_name}. Independent Esports Platform.</p>
          <div className="flex gap-4">
            <Link href="/terms" className="hover:text-slate-300">
              Terms
            </Link>
            <Link href="/privacy-policy" className="hover:text-slate-300">
              Privacy
            </Link>
            <Link href="/faq" className="hover:text-slate-300">
              FAQs
            </Link>
            <Link href="/contact" className="hover:text-slate-300">
              Grievance Desk
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

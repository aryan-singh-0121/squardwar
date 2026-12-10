import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildLanguageAlternates, buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { verifyFfadminCredentials } from '@/lib/auth/ffadmin';
import { routing } from '@/i18n/routing';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
import { isActiveUserTournamentStatus } from '@/lib/utilities/cn';
import { listPublicTournaments } from '@/features/tournaments/service';

describe('Technical SEO & Production Credential Guards', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds locale canonical URLs, hreflang alternates, and noindex tags properly', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://squadwar.in/');
    expect(getSiteUrl()).toBe('https://squadwar.in');

    const alternates = buildLanguageAlternates('/tournaments');
    expect(alternates).toEqual({
      en: 'https://squadwar.in/en/tournaments',
      hi: 'https://squadwar.in/hi/tournaments',
      'x-default': 'https://squadwar.in/en/tournaments',
    });

    const publicMeta = buildPageMetadata({
      locale: 'en',
      pathname: '/tournaments',
      title: 'Free Fire Custom Tournaments & Lobbies',
      description: 'Browse Solo, Duo, Squad & Clash Squad Free Fire custom tournaments on Squad War.',
    });
    expect(publicMeta.alternates?.canonical).toBe('https://squadwar.in/en/tournaments');
    expect(publicMeta.robots).toMatchObject({ index: true, follow: true });

    const privateMeta = buildPageMetadata({
      locale: 'en',
      pathname: '/login',
      title: 'Player Sign In',
      description: 'Restricted auth portal.',
      noindex: true,
    });
    expect(privateMeta.robots).toMatchObject({ index: false, follow: false });

    expect(buildLanguageAlternates('/')).toEqual({
      en: 'https://squadwar.in/en',
      hi: 'https://squadwar.in/hi',
      'x-default': 'https://squadwar.in/en',
    });
    expect(routing.alternateLinks).toBe(false);
  });

  it('produces deterministic sitemap lastModified timestamps instead of current request clock', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://squadwar.in');
    const firstRun = await sitemap();
    await new Promise((resolve) => setTimeout(resolve, 25));
    const secondRun = await sitemap();

    const firstHome = firstRun.find((e) => e.url === 'https://squadwar.in/en');
    const secondHome = secondRun.find((e) => e.url === 'https://squadwar.in/en');
    expect(firstHome?.lastModified).toBeInstanceOf(Date);
    expect((firstHome?.lastModified as Date).toISOString()).toBe(
      (secondHome?.lastModified as Date).toISOString()
    );
  });

  it('exposes HTTPS official Squad War Android APK download link', () => {
    expect(SQUADWAR_APK_DOWNLOAD_URL).toBe(
      'https://squardwar-downloadapk.lovable.app/api/public/download/latest'
    );
    expect(SQUADWAR_APK_DOWNLOAD_URL.startsWith('https://')).toBe(true);
  });

  it('filters user-facing tournament queries strictly to active statuses when activeOnly=true', async () => {
    expect(isActiveUserTournamentStatus('registration_open')).toBe(true);
    expect(isActiveUserTournamentStatus('live')).toBe(true);
    expect(isActiveUserTournamentStatus('published')).toBe(true);
    expect(isActiveUserTournamentStatus('completed')).toBe(false);
    expect(isActiveUserTournamentStatus('registration_closed')).toBe(false);
    expect(isActiveUserTournamentStatus('cancelled')).toBe(false);
    expect(isActiveUserTournamentStatus('draft')).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    const res = await listPublicTournaments({ activeOnly: true, pageSize: 20 });
    expect(res.items.length).toBeGreaterThan(0);
    expect(res.items.every((item) => isActiveUserTournamentStatus(item.status))).toBe(true);
  });

  it('excludes admin, ffadmin, dashboard, auth, and API paths from robots.txt and sitemap.xml', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://squadwar.in');
    const robotsConfig = robots();
    const rules = Array.isArray(robotsConfig.rules) ? robotsConfig.rules[0] : robotsConfig.rules;
    const disallowList = Array.isArray(rules?.disallow) ? rules.disallow : [];
    expect(disallowList).toContain('/api/');
    expect(disallowList).toContain('/en/admin');
    expect(disallowList).toContain('/en/ffadmin');
    expect(disallowList).toContain('/en/dashboard');
    expect(disallowList).toContain('/en/login');
    expect(robotsConfig.sitemap).toBe('https://squadwar.in/sitemap.xml');

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain('https://squadwar.in/en');
    expect(urls).toContain('https://squadwar.in/hi');
    expect(urls).toContain('https://squadwar.in/en/tournaments');
    expect(urls).toContain('https://squadwar.in/en/solo-tournaments');
    expect(urls).toContain('https://squadwar.in/en/duo-tournaments');
    expect(urls).toContain('https://squadwar.in/en/squad-tournaments');
    expect(urls).toContain('https://squadwar.in/en/how-to-join');
    expect(urls).toContain('https://squadwar.in/en/about');
    expect(urls).toContain('https://squadwar.in/en/faq');
    expect(urls).toContain('https://squadwar.in/en/privacy-policy');
    expect(urls).toContain('https://squadwar.in/en/terms');
    expect(urls).toContain('https://squadwar.in/hi/solo-tournaments');
    expect(urls.some((u) => /\/(admin|ffadmin|dashboard|wallet|login|register|api)\b/.test(u))).toBe(false);
  });

  it('rejects hardcoded ffadmin credential fallbacks in production when env vars are missing', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('FFADMIN_USERNAME', '');
    vi.stubEnv('FFADMIN_PASSWORD', '');
    vi.stubEnv('FFADMIN_PASSCODE', '');
    expect(verifyFfadminCredentials('Aryan Singh', 'Singh@@1122', '922915')).toBe(false);
  });
});

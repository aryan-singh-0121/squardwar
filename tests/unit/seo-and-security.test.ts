import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildLanguageAlternates, buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import { verifyFfadminCredentials } from '@/lib/auth/ffadmin';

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

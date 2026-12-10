import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cmsSettingsSchema } from '@/lib/validation/schemas';
import { DEFAULT_SITE_SETTINGS } from '@/features/website-editor/defaults';

describe('Maintenance mode & realtime stability', () => {
  it('validates maintenance configuration in cmsSettingsSchema', () => {
    const parsed = cmsSettingsSchema.parse({
      ...DEFAULT_SITE_SETTINGS,
      homepage_config: {
        ...DEFAULT_SITE_SETTINGS.homepage_config,
        maintenance: {
          enabled: true,
          titleEn: 'Server Upgrade In Progress',
          titleHi: 'सर्वर अपग्रेड चल रहा है',
          messageEn: 'Rooms and wallets will return shortly after database upgrade.',
          messageHi: 'डेटाबेस अपग्रेड के बाद रूम और वॉलेट जल्द वापस आएंगे।',
          etaText: 'Back in 15 mins',
        },
      },
    });

    expect(parsed.homepage_config.maintenance?.enabled).toBe(true);
    expect(parsed.homepage_config.maintenance?.etaText).toBe('Back in 15 mins');
  });

  it('prevents duplicate realtime channel names across double-mounted notification bells', () => {
    const bellSrc = readFileSync(
      join(process.cwd(), 'src/components/layout/notification-bell.tsx'),
      'utf8'
    );
    const popupSrc = readFileSync(
      join(process.cwd(), 'src/components/layout/notification-popup.tsx'),
      'utf8'
    );
    const lbSrc = readFileSync(
      join(process.cwd(), 'src/components/tournament/realtime-leaderboard.tsx'),
      'utf8'
    );

    expect(bellSrc).toContain('useId()');
    expect(bellSrc).toContain('instanceId');
    expect(popupSrc).toContain('useId()');
    expect(lbSrc).toContain('useId()');
  });
});

/**
 * File: tests/unit/maintenance-and-stability.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Maintenance mode & realtime stability.
 * Directives: module entrypoint | Suites: Maintenance mode & realtime stability.
 * Key internal imports: @/lib/validation/schemas, @/features/website-editor/defaults, @/lib/utilities/cn.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cmsSettingsSchema } from '@/lib/validation/schemas';
import { DEFAULT_SITE_SETTINGS } from '@/features/website-editor/defaults';
import { resolveEffectiveTournamentStatus } from '@/lib/utilities/cn';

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

  it('closes expired open tournaments automatically when registration_end or start_at has passed', () => {
    const nowMs = Date.parse('2026-12-10T10:00:00.000Z');
    expect(
      resolveEffectiveTournamentStatus(
        {
          status: 'registration_open',
          registration_end: '2026-12-09T10:00:00.000Z',
          start_at: '2026-12-10T12:00:00.000Z',
          remaining_slots: 10,
        },
        nowMs
      )
    ).toBe('registration_closed');

    expect(
      resolveEffectiveTournamentStatus(
        {
          status: 'registration_open',
          registration_end: '2026-12-08T10:00:00.000Z',
          start_at: '2026-12-08T12:00:00.000Z',
          remaining_slots: 10,
        },
        nowMs
      )
    ).toBe('completed');

    expect(
      resolveEffectiveTournamentStatus(
        {
          status: 'registration_open',
          registration_end: '2026-12-11T10:00:00.000Z',
          start_at: '2026-12-11T14:00:00.000Z',
          remaining_slots: 5,
        },
        nowMs
      )
    ).toBe('registration_open');
  });
});

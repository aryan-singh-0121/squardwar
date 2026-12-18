import { describe, expect, it } from 'vitest';
import {
  createFfadminSessionToken,
  verifyFfadminSessionToken,
} from '@/lib/auth/ffadmin';
import {
  hasCapability,
  isStaffAllowedAdminPath,
} from '@/lib/permissions/roles';
import { setStaffQuotaLimits, validateStaffTournamentBudget } from '@/features/admin/staff-quotas';
import {
  isValidFreeFireUid,
  normalizeFreeFireRegion,
  normalizeGamesKinboPlayerPayload,
  normalizeSiamBhauPlayerPayload,
  sanitizeFreeFireUid,
} from '@/lib/freefire/freefire-api';

describe('Staff Admin & Father Admin Session RBAC', () => {
  it('distinguishes super_admin (Father Admin) and staff_admin cookie tokens cleanly', () => {
    const fatherToken = createFfadminSessionToken('Aryan Singh', { role: 'super_admin' });
    const fatherParsed = verifyFfadminSessionToken(fatherToken);
    expect(fatherParsed.valid).toBe(true);
    expect(fatherParsed.role).toBe('super_admin');
    expect(fatherParsed.username).toBe('Aryan Singh');

    const staffToken = createFfadminSessionToken('match_host_1', {
      role: 'staff_admin',
      staffId: '11111111-1111-4111-8111-111111111111',
      fixedEmail: 'staff1@gmail.com',
    });
    const staffParsed = verifyFfadminSessionToken(staffToken);
    expect(staffParsed.valid).toBe(true);
    expect(staffParsed.role).toBe('staff_admin');
    expect(staffParsed.fixedEmail).toBe('staff1@gmail.com');
    expect(staffParsed.staffId).toBe('11111111-1111-4111-8111-111111111111');
  });

  it('strictly limits staff_admin capabilities to match operations only', () => {
    expect(hasCapability(['staff_admin'], 'manage_tournaments')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_registrations')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_matches')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_room_credentials')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_results')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_disputes')).toBe(true);
    expect(hasCapability(['staff_admin'], 'manage_media')).toBe(true);

    // Strictly denied Father Admin capabilities:
    expect(hasCapability(['staff_admin'], 'manage_staff_admins')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_wallet_payouts')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_players_moderate')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_roles')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_site_settings')).toBe(false);
    expect(hasCapability(['staff_admin'], 'manage_announcements')).toBe(false);

    // Father Admin retains everything:
    expect(hasCapability(['super_admin'], 'manage_staff_admins')).toBe(true);
    expect(hasCapability(['super_admin'], 'manage_wallet_payouts')).toBe(true);
    expect(hasCapability(['super_admin'], 'manage_site_settings')).toBe(true);
  });

  it('restricts staff_admin admin subpaths at Edge and layout level', () => {
    expect(isStaffAllowedAdminPath('')).toBe(true);
    expect(isStaffAllowedAdminPath('/tournaments')).toBe(true);
    expect(isStaffAllowedAdminPath('/matches')).toBe(true);
    expect(isStaffAllowedAdminPath('/registrations')).toBe(true);
    expect(isStaffAllowedAdminPath('/results')).toBe(true);
    expect(isStaffAllowedAdminPath('/disputes')).toBe(true);
    expect(isStaffAllowedAdminPath('/media')).toBe(true);

    expect(isStaffAllowedAdminPath('/staff')).toBe(false);
    expect(isStaffAllowedAdminPath('/payouts')).toBe(false);
    expect(isStaffAllowedAdminPath('/payments')).toBe(false);
    expect(isStaffAllowedAdminPath('/tokens')).toBe(false);
    expect(isStaffAllowedAdminPath('/ledger')).toBe(false);
    expect(isStaffAllowedAdminPath('/controls')).toBe(false);
    expect(isStaffAllowedAdminPath('/players')).toBe(false);
    expect(isStaffAllowedAdminPath('/cms')).toBe(false);
    expect(isStaffAllowedAdminPath('/logs')).toBe(false);
    expect(isStaffAllowedAdminPath('/notifications')).toBe(false);
    expect(isStaffAllowedAdminPath('/announcements')).toBe(false);
    expect(isStaffAllowedAdminPath('/support')).toBe(false);
  });

  it('validates fixed staff match creation limits and assigned token budgets cleanly', async () => {
    const preview = await setStaffQuotaLimits({
      staffId: '11111111-1111-4111-8111-111111111111',
      maxMatchesLimit: 5,
      assignedTokensLimit: 500,
    });
    expect(preview.max_matches_limit).toBe(5);
    expect(preview.assigned_tokens_limit).toBe(500);

    const overBudget = await validateStaffTournamentBudget({
      staffId: '11111111-1111-4111-8111-111111111111',
      plannedPrizeTokens: 1500,
      isNewTournament: true,
    });
    expect(overBudget.ok).toBe(false);

    const withinBudget = await validateStaffTournamentBudget({
      staffId: '11111111-1111-4111-8111-111111111111',
      plannedPrizeTokens: 400,
      isNewTournament: true,
    });
    expect(withinBudget.ok).toBe(true);
  });
});

describe('siambhau/FreeFireApi Plugin Integration', () => {
  it('sanitizes and validates numeric Free Fire UIDs and regions', () => {
    expect(sanitizeFreeFireUid(' UID 2579-249340 ')).toBe('2579249340');
    expect(isValidFreeFireUid('2579249340')).toBe(true);
    expect(isValidFreeFireUid('12345')).toBe(false);
    expect(normalizeFreeFireRegion('bd')).toBe('BD');
    expect(normalizeFreeFireRegion('unknown')).toBe('IND');
  });

  it('normalizes SiamBhau FreeFireInfo and BanCheck payloads cleanly', () => {
    const normalized = normalizeSiamBhauPlayerPayload(
      '2579249340',
      'IND',
      {
        basicInfo: {
          accountId: '2579249340',
          nickname: 'SiamBhauPro',
          level: 72,
          liked: 61695,
          rankingPoints: 3400,
          csRankingPoints: 140,
          releaseVersion: 'OB53',
          bannerId: 901000011,
          headPic: 902028017,
        },
        clanBasicInfo: { clanName: 'SquadWarEsports' },
        profileInfo: { avatarId: 102000022 },
      },
      {
        nickname: 'SiamBhauPro',
        ban_status: 'Not banned',
      }
    );

    expect(normalized.found).toBe(true);
    expect(normalized.nickname).toBe('SiamBhauPro');
    expect(normalized.level).toBe(72);
    expect(normalized.guildName).toBe('SquadWarEsports');
    expect(normalized.isBanned).toBe(false);
    expect(normalized.source).toBe('siambhau_freefire_api');
  });

  it('normalizes GamesKinbo /ff-info/get payloads cleanly', () => {
    const normalized = normalizeGamesKinboPlayerPayload('5153327464', 'IND', {
      AccountInfo: {
        AccountName: 'KinboChamp',
        AccountLevel: 82,
        AccountLikes: 39696,
        AccountRegion: 'IND',
        AccountSeasonId: 48,
      },
      AccountProfileInfo: {
        BrRankPoint: 5943,
        CsRankPoint: 79,
      },
      GuildInfo: {
        GuildName: 'SquadWarIND',
      },
    });

    expect(normalized.found).toBe(true);
    expect(normalized.uid).toBe('5153327464');
    expect(normalized.region).toBe('IND');
    expect(normalized.nickname).toBe('KinboChamp');
    expect(normalized.level).toBe(82);
    expect(normalized.likes).toBe(39696);
    expect(normalized.brRank).toBe(5943);
    expect(normalized.csRank).toBe(79);
    expect(normalized.guildName).toBe('SquadWarIND');
    expect(normalized.releaseVersion).toBe('S48');
    expect(normalized.source).toBe('gameskinbo_freefire_api');
  });
});

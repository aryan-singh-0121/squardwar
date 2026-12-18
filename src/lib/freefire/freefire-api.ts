const FREEFIRE_REGIONS = [
  'IND',
  'BD',
  'SG',
  'BR',
  'ID',
  'TH',
  'VN',
  'TW',
  'EU',
  'ME',
  'SAC',
  'NA',
] as const;

export type FreeFireRegion = (typeof FREEFIRE_REGIONS)[number];

export interface FreeFirePlayerLookupResult {
  found: boolean;
  uid: string;
  region: FreeFireRegion;
  nickname: string | null;
  level: number | null;
  likes: number | null;
  brRank: number | null;
  csRank: number | null;
  guildName: string | null;
  releaseVersion: string | null;
  avatarId: number | null;
  bannerId: number | null;
  headPic: number | null;
  banStatus: string | null;
  isBanned: boolean | null;
  source: 'gameskinbo_freefire_api' | 'siambhau_freefire_api' | 'squad_war_registry' | 'unconfigured';
  apiConfigured: boolean;
  message?: string;
}

interface CacheEntry {
  expiresAt: number;
  value: FreeFirePlayerLookupResult;
}

const lookupCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 60 * 1000;

export function sanitizeFreeFireUid(input: string | null | undefined): string {
  return String(input ?? '').replace(/\D/g, '').slice(0, 15);
}

export function isValidFreeFireUid(uid: string): boolean {
  return /^\d{6,15}$/.test(uid);
}

export function normalizeFreeFireRegion(region: string | null | undefined): FreeFireRegion {
  const upper = String(region ?? 'IND').trim().toUpperCase();
  if ((FREEFIRE_REGIONS as readonly string[]).includes(upper)) {
    return upper as FreeFireRegion;
  }
  return 'IND';
}

function getFreeFireApiConfig() {
  const baseUrl = (process.env.FREEFIRE_API_BASE_URL?.trim() || 'https://api.gameskinbo.com').replace(/\/+$/, '');
  const apiKey = process.env.FREEFIRE_API_KEY?.trim() || '';
  const provider: 'gameskinbo' | 'siambhau' = baseUrl.toLowerCase().includes('siambhau') ? 'siambhau' : 'gameskinbo';
  return {
    baseUrl,
    apiKey,
    provider,
    configured: Boolean(apiKey),
  };
}

function emptyFreeFireLookupResult(params: {
  uid: string;
  region: FreeFireRegion;
  source: FreeFirePlayerLookupResult['source'];
  apiConfigured: boolean;
  message: string;
  banStatus?: string | null;
  isBanned?: boolean | null;
}): FreeFirePlayerLookupResult {
  return {
    found: false,
    uid: params.uid,
    region: params.region,
    nickname: null,
    level: null,
    likes: null,
    brRank: null,
    csRank: null,
    guildName: null,
    releaseVersion: null,
    avatarId: null,
    bannerId: null,
    headPic: null,
    banStatus: params.banStatus ?? null,
    isBanned: params.isBanned ?? null,
    source: params.source,
    apiConfigured: params.apiConfigured,
    message: params.message,
  };
}

function readNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function readStr(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export function normalizeGamesKinboPlayerPayload(
  uid: string,
  region: FreeFireRegion,
  payload: Record<string, unknown> | null
): FreeFirePlayerLookupResult {
  const account = (payload?.AccountInfo ?? payload?.accountInfo ?? null) as Record<string, unknown> | null;
  const profile = (payload?.AccountProfileInfo ?? payload?.accountProfileInfo ?? null) as Record<string, unknown> | null;
  const guild = (
    payload?.GuildInfo ??
    payload?.guildInfo ??
    payload?.ClanInfo ??
    payload?.clanBasicInfo ??
    null
  ) as Record<string, unknown> | null;

  const nickname = readStr(account?.AccountName ?? account?.nickname ?? payload?.nickname);
  if (!account || !nickname) {
    return emptyFreeFireLookupResult({
      uid,
      region,
      source: 'gameskinbo_freefire_api',
      apiConfigured: true,
      message: 'Free Fire UID was not found in this region.',
    });
  }

  const resolvedRegion = normalizeFreeFireRegion(readStr(account.AccountRegion) ?? region);

  return {
    found: true,
    uid: readStr(account.AccountUid ?? account.AccountId ?? account.uid) ?? uid,
    region: resolvedRegion,
    nickname,
    level: readNum(account.AccountLevel),
    likes: readNum(account.AccountLikes),
    brRank: readNum(profile?.BrRankPoint ?? profile?.BrMaxRank),
    csRank: readNum(profile?.CsRankPoint ?? profile?.CsMaxRank),
    guildName: readStr(guild?.GuildName ?? guild?.ClanName ?? guild?.clanName),
    releaseVersion: readStr(account.AccountSeasonId ? `S${String(account.AccountSeasonId)}` : null),
    avatarId: readNum(profile?.AvatarId ?? account.AccountAvatarId),
    bannerId: readNum(profile?.BannerId ?? account.AccountBannerId),
    headPic: readNum(profile?.HeadPic ?? account.AccountHeadPic),
    banStatus: 'Active',
    isBanned: false,
    source: 'gameskinbo_freefire_api',
    apiConfigured: true,
  };
}

export function normalizeSiamBhauPlayerPayload(
  uid: string,
  region: FreeFireRegion,
  profilePayload: Record<string, unknown> | null,
  banPayload: Record<string, unknown> | null
): FreeFirePlayerLookupResult {
  const basic = (profilePayload?.basicInfo ?? null) as Record<string, unknown> | null;
  const clan = (profilePayload?.clanBasicInfo ?? null) as Record<string, unknown> | null;

  const nicknameRaw = basic?.nickname ?? banPayload?.nickname;
  const nickname = typeof nicknameRaw === 'string' && nicknameRaw.trim() ? nicknameRaw.trim() : null;
  const banStatus = typeof banPayload?.ban_status === 'string' ? banPayload.ban_status : null;
  const isBanned = banStatus ? !banStatus.toLowerCase().includes('not banned') : null;

  if (!basic && !nickname) {
    return emptyFreeFireLookupResult({
      uid,
      region,
      banStatus,
      isBanned,
      source: 'siambhau_freefire_api',
      apiConfigured: true,
      message: 'Free Fire UID was not found in this region.',
    });
  }

  return {
    found: true,
    uid: typeof basic?.accountId === 'string' ? basic.accountId : uid,
    region,
    nickname,
    level: typeof basic?.level === 'number' ? basic.level : null,
    likes: typeof basic?.liked === 'number' ? basic.liked : null,
    brRank: typeof basic?.rankingPoints === 'number' ? basic.rankingPoints : null,
    csRank: typeof basic?.csRankingPoints === 'number' ? basic.csRankingPoints : null,
    guildName: typeof clan?.clanName === 'string' && clan.clanName.trim() ? clan.clanName.trim() : null,
    releaseVersion: typeof basic?.releaseVersion === 'string' ? basic.releaseVersion : null,
    avatarId: typeof (profilePayload?.profileInfo as Record<string, unknown> | undefined)?.avatarId === 'number'
      ? Number((profilePayload?.profileInfo as Record<string, unknown>).avatarId)
      : null,
    bannerId: typeof basic?.bannerId === 'number' ? basic.bannerId : null,
    headPic: typeof basic?.headPic === 'number' ? basic.headPic : null,
    banStatus: banStatus ?? 'Not checked',
    isBanned,
    source: 'siambhau_freefire_api',
    apiConfigured: true,
  };
}

export async function lookupFreeFirePlayer(
  rawUid: string,
  rawRegion?: string | null
): Promise<FreeFirePlayerLookupResult> {
  const uid = sanitizeFreeFireUid(rawUid);
  const region = normalizeFreeFireRegion(rawRegion);
  const { baseUrl, apiKey, provider, configured } = getFreeFireApiConfig();
  const providerSource: FreeFirePlayerLookupResult['source'] =
    provider === 'gameskinbo' ? 'gameskinbo_freefire_api' : 'siambhau_freefire_api';

  if (!isValidFreeFireUid(uid)) {
    return emptyFreeFireLookupResult({
      uid,
      region,
      source: configured ? providerSource : 'unconfigured',
      apiConfigured: configured,
      message: 'Enter a valid 6 to 15 digit numeric Free Fire UID.',
    });
  }

  const cacheKey = `${provider}:${region}:${uid}:${configured ? 'live' : 'nocfg'}`;
  const cached = lookupCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  if (!configured) {
    return emptyFreeFireLookupResult({
      uid,
      region,
      source: 'unconfigured',
      apiConfigured: false,
      message: 'Live Free Fire API key (FREEFIRE_API_KEY) not set in environment; local Squad War registry check applied.',
    });
  }

  try {
    if (provider === 'gameskinbo') {
      const infoUrl = `${baseUrl}/ff-info/get?uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}`;
      const res = await fetch(infoUrl, {
        headers: {
          'x-api-key': apiKey,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6500),
        cache: 'no-store',
      });

      const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok) {
        const message =
          res.status === 402
            ? 'Free Fire UID was not found in this region.'
            : res.status === 429
              ? 'Free Fire API lookup quota reached temporarily; retry shortly or save UID directly.'
              : readStr(payload?.error) ?? 'Unable to verify Free Fire UID right now.';
        return emptyFreeFireLookupResult({
          uid,
          region,
          source: 'gameskinbo_freefire_api',
          apiConfigured: true,
          message,
        });
      }

      const normalized = normalizeGamesKinboPlayerPayload(uid, region, payload);
      if (normalized.found) {
        lookupCache.set(cacheKey, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          value: normalized,
        });
      }
      return normalized;
    }

    const infoUrl = `${baseUrl}/freefireinfo/bhau?uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}&key=${encodeURIComponent(apiKey)}`;
    const banUrl = `${baseUrl}/bancheck/bancheck?uid=${encodeURIComponent(uid)}&key=${encodeURIComponent(apiKey)}`;

    const [infoRes, banRes] = await Promise.all([
      fetch(infoUrl, { signal: AbortSignal.timeout(6500), cache: 'no-store' }),
      fetch(banUrl, { signal: AbortSignal.timeout(6500), cache: 'no-store' }).catch(() => null),
    ]);

    const infoJson = infoRes.ok ? ((await infoRes.json().catch(() => null)) as Record<string, unknown> | null) : null;
    const banJson = banRes?.ok ? ((await banRes.json().catch(() => null)) as Record<string, unknown> | null) : null;

    if (infoJson?.error) {
      return emptyFreeFireLookupResult({
        uid,
        region,
        source: 'siambhau_freefire_api',
        apiConfigured: true,
        message: String(infoJson.error),
      });
    }

    const normalized = normalizeSiamBhauPlayerPayload(uid, region, infoJson, banJson);
    if (normalized.found) {
      lookupCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        value: normalized,
      });
    }
    return normalized;
  } catch {
    return emptyFreeFireLookupResult({
      uid,
      region,
      source: providerSource,
      apiConfigured: true,
      message: 'Free Fire API upstream timed out. Please retry or save UID directly.',
    });
  }
}

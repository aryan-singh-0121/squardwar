export const FREEFIRE_REGIONS = [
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
  source: 'siambhau_freefire_api' | 'squad_war_registry' | 'unconfigured';
  apiConfigured: boolean;
  message?: string;
}

interface CacheEntry {
  expiresAt: number;
  value: FreeFirePlayerLookupResult;
}

const lookupCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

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

export function getFreeFireApiConfig() {
  const baseUrl = (process.env.FREEFIRE_API_BASE_URL?.trim() || 'https://siambhau69.eu.cc').replace(/\/+$/, '');
  const apiKey = process.env.FREEFIRE_API_KEY?.trim() || '';
  return {
    baseUrl,
    apiKey,
    configured: Boolean(apiKey),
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
    return {
      found: false,
      uid,
      region,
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
      banStatus,
      isBanned,
      source: 'siambhau_freefire_api',
      apiConfigured: true,
      message: 'Free Fire UID was not found in this region.',
    };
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
  const { baseUrl, apiKey, configured } = getFreeFireApiConfig();

  if (!isValidFreeFireUid(uid)) {
    return {
      found: false,
      uid,
      region,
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
      banStatus: null,
      isBanned: null,
      source: configured ? 'siambhau_freefire_api' : 'unconfigured',
      apiConfigured: configured,
      message: 'Enter a valid 6 to 15 digit numeric Free Fire UID.',
    };
  }

  const cacheKey = `${region}:${uid}:${configured ? 'live' : 'nocfg'}`;
  const cached = lookupCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  if (!configured) {
    return {
      found: false,
      uid,
      region,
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
      banStatus: null,
      isBanned: null,
      source: 'unconfigured',
      apiConfigured: false,
      message: 'Live FreeFireApi key (FREEFIRE_API_KEY from siambhau/FreeFireApi) not set in environment; local Squad War registry check applied.',
    };
  }

  try {
    const infoUrl = `${baseUrl}/freefireinfo/bhau?uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}&key=${encodeURIComponent(apiKey)}`;
    const banUrl = `${baseUrl}/bancheck/bancheck?uid=${encodeURIComponent(uid)}&key=${encodeURIComponent(apiKey)}`;

    const [infoRes, banRes] = await Promise.all([
      fetch(infoUrl, { signal: AbortSignal.timeout(6500), cache: 'no-store' }),
      fetch(banUrl, { signal: AbortSignal.timeout(6500), cache: 'no-store' }).catch(() => null),
    ]);

    const infoJson = infoRes.ok ? ((await infoRes.json().catch(() => null)) as Record<string, unknown> | null) : null;
    const banJson = banRes?.ok ? ((await banRes.json().catch(() => null)) as Record<string, unknown> | null) : null;

    if (infoJson?.error) {
      return {
        found: false,
        uid,
        region,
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
        banStatus: null,
        isBanned: null,
        source: 'siambhau_freefire_api',
        apiConfigured: true,
        message: String(infoJson.error),
      };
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
    return {
      found: false,
      uid,
      region,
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
      banStatus: null,
      isBanned: null,
      source: 'siambhau_freefire_api',
      apiConfigured: true,
      message: 'FreeFireApi upstream timed out. Please retry or check local verified UID.',
    };
  }
}

/**
 * File: src/lib/freefire/freefire-api.ts
 * Kya Kam Hai (Job): Infrastructure library (freefire/freefire-api) shared across middleware, APIs & SSR.
 * Controls Features: Free Fire UID lookup & multi-key round-robin check, L1 + Cloudflare D1 + Next.js ISR caching.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: isValidFreeFireUid, normalizeFreeFireRegion, sanitizeFreeFireUid, FreeFireRegion, FreeFirePlayerLookupResult, resetFreeFireKeyPoolForTests (+6 more).
 * Dependencies: @/lib/freefire/uid-utils, @/lib/freefire/uid-lookup-cache, @/lib/cloudflare/edge-client, @/lib/utilities/after-task.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import {
  isValidFreeFireUid,
  normalizeFreeFireRegion,
  sanitizeFreeFireUid,
  type FreeFireRegion,
} from '@/lib/freefire/uid-utils';
import {
  clearPersistentUidCacheForTests,
  readPersistentUidCache,
  resetPersistentUidCacheMemoryOnlyForTests,
  writePersistentUidCache,
} from '@/lib/freefire/uid-lookup-cache';
import {
  readCloudflareEdgeCache,
  writeCloudflareEdgeCache,
} from '@/lib/cloudflare/edge-client';
import { scheduleBackgroundTask } from '@/lib/utilities/after-task';

export {
  isValidFreeFireUid,
  normalizeFreeFireRegion,
  sanitizeFreeFireUid,
  type FreeFireRegion,
};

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
  cached?: boolean;
  message?: string;
}

interface CacheEntry {
  expiresAt: number;
  value: FreeFirePlayerLookupResult;
}

const lookupCache = new Map<string, CacheEntry>();
const inflightLookups = new Map<string, Promise<FreeFirePlayerLookupResult>>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const PER_KEY_WINDOW_MS = 60_000;
const PER_KEY_MAX_RPM = 5;
const RATE_LIMIT_COOLDOWN_MS = 65_000;
const QUOTA_EXHAUSTED_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const AUTH_ERROR_COOLDOWN_MS = 30 * 60 * 1000;

interface FreeFireKeyPoolState {
  cursor: number;
  cooldownUntil: Map<string, number>;
  minuteHits: Map<string, number[]>;
}

const globalForKeyPool = globalThis as unknown as {
  __axFreeFireKeyPool?: FreeFireKeyPoolState;
};

function getKeyPool(): FreeFireKeyPoolState {
  if (!globalForKeyPool.__axFreeFireKeyPool) {
    globalForKeyPool.__axFreeFireKeyPool = {
      cursor: 0,
      cooldownUntil: new Map<string, number>(),
      minuteHits: new Map<string, number[]>(),
    };
  }
  return globalForKeyPool.__axFreeFireKeyPool;
}

export function resetFreeFireKeyPoolForTests(): void {
  lookupCache.clear();
  inflightLookups.clear();
  clearPersistentUidCacheForTests();
  const pool = getKeyPool();
  pool.cursor = 0;
  pool.cooldownUntil.clear();
  pool.minuteHits.clear();
}

export function resetFreeFireMemoryCacheOnlyForTests(): void {
  lookupCache.clear();
  inflightLookups.clear();
  resetPersistentUidCacheMemoryOnlyForTests();
}

async function persistLookupResult(
  cacheKey: string,
  d1Key: string,
  configured: boolean,
  result: FreeFirePlayerLookupResult
): Promise<void> {
  const ttlMs = result.found ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
  lookupCache.set(cacheKey, {
    expiresAt: Date.now() + ttlMs,
    value: result,
  });
  await writePersistentUidCache(cacheKey, result, ttlMs);
  if (configured) {
    const ttlSeconds = Math.floor(ttlMs / 1000);
    scheduleBackgroundTask(() => writeCloudflareEdgeCache(d1Key, result, ttlSeconds, 'api'));
  }
}

export function parseFreeFireApiKeys(
  rawList: string | null | undefined,
  fallbackSingle?: string | null
): string[] {
  const seen = new Set<string>();
  const combined = [rawList ?? '', fallbackSingle ?? ''].join(',');
  for (const part of combined.split(/[\s,;]+/)) {
    const clean = part.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
    }
  }
  return Array.from(seen);
}

export function selectRoundRobinApiKeyOrder(keys: string[], now = Date.now()): string[] {
  if (keys.length === 0) return [];
  const pool = getKeyPool();
  const ordered: string[] = [];
  const start = pool.cursor % keys.length;

  for (let offset = 0; offset < keys.length; offset += 1) {
    const idx = (start + offset) % keys.length;
    const key = keys[idx];
    const cooldownEnd = pool.cooldownUntil.get(key) ?? 0;
    if (cooldownEnd > now) {
      continue;
    }
    if (cooldownEnd > 0) {
      pool.cooldownUntil.delete(key);
    }

    const recentHits = (pool.minuteHits.get(key) ?? []).filter((ts) => now - ts < PER_KEY_WINDOW_MS);
    pool.minuteHits.set(key, recentHits);
    if (recentHits.length < PER_KEY_MAX_RPM) {
      ordered.push(key);
    }
  }

  if (ordered.length > 0) {
    const pickedIndex = keys.indexOf(ordered[0]);
    pool.cursor = (pickedIndex + 1) % keys.length;
  }

  return ordered;
}

function recordKeyUse(key: string, keys: string[], now = Date.now()): void {
  const pool = getKeyPool();
  const recent = (pool.minuteHits.get(key) ?? []).filter((ts) => now - ts < PER_KEY_WINDOW_MS);
  recent.push(now);
  pool.minuteHits.set(key, recent);
  const usedIndex = keys.indexOf(key);
  if (usedIndex >= 0 && keys.length > 1) {
    pool.cursor = (usedIndex + 1) % keys.length;
  }
}

function markKeyCooldown(key: string, durationMs: number, keys: string[], now = Date.now()): void {
  const pool = getKeyPool();
  pool.cooldownUntil.set(key, now + durationMs);
  const failedIndex = keys.indexOf(key);
  if (failedIndex >= 0 && keys.length > 1) {
    pool.cursor = (failedIndex + 1) % keys.length;
  }
}

// UID validation & normalization helpers live in ./uid-utils.ts

function getFreeFireApiConfig() {
  const baseUrl = (process.env.FREEFIRE_API_BASE_URL?.trim() || 'https://api.gameskinbo.com').replace(/\/+$/, '');
  const apiKeys = parseFreeFireApiKeys(process.env.FREEFIRE_API_KEYS, process.env.FREEFIRE_API_KEY);
  const provider: 'gameskinbo' | 'siambhau' = baseUrl.toLowerCase().includes('siambhau') ? 'siambhau' : 'gameskinbo';
  return {
    baseUrl,
    apiKey: apiKeys[0] ?? '',
    apiKeys,
    provider,
    configured: apiKeys.length > 0,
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
  const { baseUrl, apiKeys, provider, configured } = getFreeFireApiConfig();
  const providerSource: FreeFirePlayerLookupResult['source'] =
    provider === 'gameskinbo' ? 'gameskinbo_freefire_api' : 'siambhau_freefire_api';

  if (!isValidFreeFireUid(uid)) {
    return emptyFreeFireLookupResult({
      uid,
      region,
      source: configured ? providerSource : 'unconfigured',
      apiConfigured: configured,
      message: 'Enter a valid 8 to 15 digit numeric Free Fire UID.',
    });
  }

  const cacheKey = `${provider}:${region}:${uid}:${configured ? 'live' : 'nocfg'}`;
  const cached = lookupCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, cached: true };
  }

  const fileCached = readPersistentUidCache<FreeFirePlayerLookupResult>(cacheKey);
  if (fileCached && fileCached.expiresAt > Date.now()) {
    const cachedResult = { ...fileCached.value, cached: true };
    lookupCache.set(cacheKey, { expiresAt: fileCached.expiresAt, value: cachedResult });
    return cachedResult;
  }

  const d1Key = `ff_uid_lookup_v1_${provider}_${region}_${uid}`;
  if (configured) {
    const edgeCached = await readCloudflareEdgeCache<FreeFirePlayerLookupResult>(d1Key, 'api');
    if (edgeCached) {
      const ttl = edgeCached.found ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
      const cachedResult = { ...edgeCached, cached: true };
      lookupCache.set(cacheKey, { expiresAt: Date.now() + ttl, value: cachedResult });
      await writePersistentUidCache(cacheKey, cachedResult, ttl);
      return cachedResult;
    }
  }

  const inflight = inflightLookups.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  if (!configured) {
    return emptyFreeFireLookupResult({
      uid,
      region,
      source: 'unconfigured',
      apiConfigured: false,
      message: 'Live Free Fire API key (FREEFIRE_API_KEY / FREEFIRE_API_KEYS) not set in environment; local Squad War registry check applied.',
    });
  }

  const promise = (async (): Promise<FreeFirePlayerLookupResult> => {
    const candidateKeys = selectRoundRobinApiKeyOrder(apiKeys);
    if (candidateKeys.length === 0) {
      return emptyFreeFireLookupResult({
        uid,
        region,
        source: providerSource,
        apiConfigured: true,
        message: 'Free Fire lookup keys reached 5 req/min per-key limit; retry in a few seconds or save UID directly.',
      });
    }

    if (provider === 'gameskinbo') {
      let lastErrorMessage = 'Unable to verify Free Fire UID right now.';

      for (const key of candidateKeys) {
        recordKeyUse(key, apiKeys);
        try {
          const infoUrl = `${baseUrl}/ff-info/get?uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}`;
          const res = await fetch(infoUrl, {
            headers: {
              'x-api-key': key,
              Accept: 'application/json',
            },
            signal: AbortSignal.timeout(6500),
            cache: 'no-store',
          });

          const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
          if (res.ok) {
            const normalized = normalizeGamesKinboPlayerPayload(uid, region, payload);
            await persistLookupResult(cacheKey, d1Key, configured, normalized);
            return normalized;
          }

          const rawErr = readStr(payload?.error) ?? '';
          if (
            res.status === 402 ||
            res.status === 404 ||
            (res.status === 400 && /not\s*found|invalid\s*uid/i.test(rawErr))
          ) {
            const notFound = emptyFreeFireLookupResult({
              uid,
              region,
              source: 'gameskinbo_freefire_api',
              apiConfigured: true,
              message: 'Free Fire UID was not found in this region.',
            });
            await persistLookupResult(cacheKey, d1Key, configured, notFound);
            return notFound;
          }

          if (res.status === 429) {
            const isMonthlyExhausted = /limit exceeded|upgrade your plan/i.test(rawErr);
            markKeyCooldown(
              key,
              isMonthlyExhausted ? QUOTA_EXHAUSTED_COOLDOWN_MS : RATE_LIMIT_COOLDOWN_MS,
              apiKeys
            );
            lastErrorMessage = 'Free Fire API lookup quota reached temporarily; retry shortly or save UID directly.';
            continue;
          }

          if (res.status === 401 || res.status === 403) {
            markKeyCooldown(key, AUTH_ERROR_COOLDOWN_MS, apiKeys);
            lastErrorMessage = rawErr || 'Free Fire API key rejected by provider.';
            continue;
          }

          lastErrorMessage = rawErr || lastErrorMessage;
        } catch {
          markKeyCooldown(key, RATE_LIMIT_COOLDOWN_MS, apiKeys);
          lastErrorMessage = 'Free Fire API upstream timed out. Please retry or save UID directly.';
        }
      }

      return emptyFreeFireLookupResult({
        uid,
        region,
        source: 'gameskinbo_freefire_api',
        apiConfigured: true,
        message: lastErrorMessage,
      });
    }

    let lastSiamErr = 'Free Fire API upstream timed out. Please retry or save UID directly.';
    for (const key of candidateKeys) {
      recordKeyUse(key, apiKeys);
      try {
        const infoUrl = `${baseUrl}/freefireinfo/bhau?uid=${encodeURIComponent(uid)}&region=${encodeURIComponent(region)}&key=${encodeURIComponent(key)}`;
        const banUrl = `${baseUrl}/bancheck/bancheck?uid=${encodeURIComponent(uid)}&key=${encodeURIComponent(key)}`;

        const [infoRes, banRes] = await Promise.all([
          fetch(infoUrl, { signal: AbortSignal.timeout(6500), cache: 'no-store' }),
          fetch(banUrl, { signal: AbortSignal.timeout(6500), cache: 'no-store' }).catch(() => null),
        ]);

        if (infoRes.status === 429 || infoRes.status === 401 || infoRes.status === 403) {
          markKeyCooldown(
            key,
            infoRes.status === 429 ? RATE_LIMIT_COOLDOWN_MS : AUTH_ERROR_COOLDOWN_MS,
            apiKeys
          );
          continue;
        }

        const infoJson = infoRes.ok ? ((await infoRes.json().catch(() => null)) as Record<string, unknown> | null) : null;
        const banJson = banRes?.ok ? ((await banRes.json().catch(() => null)) as Record<string, unknown> | null) : null;

        if (infoJson?.error) {
          const notFound = emptyFreeFireLookupResult({
            uid,
            region,
            source: 'siambhau_freefire_api',
            apiConfigured: true,
            message: String(infoJson.error),
          });
          await persistLookupResult(cacheKey, d1Key, configured, notFound);
          return notFound;
        }

        const normalized = normalizeSiamBhauPlayerPayload(uid, region, infoJson, banJson);
        await persistLookupResult(cacheKey, d1Key, configured, normalized);
        return normalized;
      } catch {
        markKeyCooldown(key, RATE_LIMIT_COOLDOWN_MS, apiKeys);
        lastSiamErr = 'Free Fire API upstream timed out. Please retry or save UID directly.';
      }
    }

    return emptyFreeFireLookupResult({
      uid,
      region,
      source: 'siambhau_freefire_api',
      apiConfigured: true,
      message: lastSiamErr,
    });
  })().finally(() => {
    inflightLookups.delete(cacheKey);
  });

  inflightLookups.set(cacheKey, promise);
  return promise;
}

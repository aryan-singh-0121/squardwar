/**
 * File: src/lib/tournaments/br-json-payout.ts
 * Purpose: Core library utility (tournaments) providing security, caching, external API, or validation primitives.
 * Exports: BrJsonParticipantTarget, BrJsonParseOutcome, parseBrPayoutJson.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export interface BrJsonParticipantTarget {
  registrationId: string;
  seatNumber: number;
  playerUid: string;
  playerIgn: string;
  username: string;
}

interface BrJsonMatchedPayout {
  registrationId: string;
  kills: number;
  rewardTokens: number;
}

interface BrJsonParseResult {
  ok: true;
  matched: BrJsonMatchedPayout[];
  unmatchedCount: number;
}

export type BrJsonParseOutcome = BrJsonParseResult | { ok: false; error: string };

function toNonNegativeInt(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function normalizeTextKey(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

/**
 * Parses Admin-supplied JSON scoreboard/kill data for 48-player BR matches and matches
 * joined players by Free Fire UID, Seat Number, IGN/Username, or Registration ID.
 */
export function parseBrPayoutJson(
  rawJson: string,
  participants: BrJsonParticipantTarget[],
  perKillRate: number
): BrJsonParseOutcome {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste JSON data first.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Check brackets and quotes.' };
  }

  let entries: Array<Record<string, unknown>> = [];
  if (Array.isArray(parsed)) {
    entries = parsed.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const nestedList = obj.results ?? obj.players ?? obj.entries ?? obj.data;
    if (Array.isArray(nestedList)) {
      entries = nestedList.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
    } else {
      entries = Object.entries(obj).map(([key, val]) => {
        if (typeof val === 'number') {
          return { key, kills: val };
        }
        if (val && typeof val === 'object') {
          return { key, ...(val as Record<string, unknown>) };
        }
        return { key };
      });
    }
  } else {
    return { ok: false, error: 'JSON must be an array of player objects or a UID/seat map.' };
  }

  if (entries.length === 0) {
    return { ok: false, error: 'No player entries found in JSON.' };
  }

  const byRegId = new Map<string, BrJsonParticipantTarget>();
  const byUid = new Map<string, BrJsonParticipantTarget>();
  const bySeat = new Map<number, BrJsonParticipantTarget>();
  const byIgn = new Map<string, BrJsonParticipantTarget>();
  for (const p of participants) {
    byRegId.set(p.registrationId, p);
    if (p.playerUid) byUid.set(p.playerUid.replace(/\D/g, ''), p);
    bySeat.set(p.seatNumber, p);
    if (p.playerIgn) byIgn.set(normalizeTextKey(p.playerIgn), p);
    if (p.username) byIgn.set(normalizeTextKey(p.username), p);
  }

  const matchedMap = new Map<string, BrJsonMatchedPayout>();
  let unmatchedCount = 0;

  for (const entry of entries) {
    const regCandidate = typeof entry.registrationId === 'string' ? entry.registrationId.trim() : '';
    const uidRaw = String(
      entry.uid ?? entry.ff_uid ?? entry.player_uid ?? entry.freefire_uid ?? entry.key ?? ''
    ).replace(/\D/g, '');
    const seatCandidate = toNonNegativeInt(
      entry.seat ?? entry.seatNumber ?? entry.seat_number ?? (/^\d{1,2}$/.test(String(entry.key ?? '').trim()) ? entry.key : undefined)
    );
    const ignKey = normalizeTextKey(entry.ign ?? entry.player_ign ?? entry.name ?? entry.username);

    const target =
      (regCandidate ? byRegId.get(regCandidate) : undefined) ??
      (uidRaw.length >= 6 ? byUid.get(uidRaw) : undefined) ??
      (seatCandidate !== null && seatCandidate >= 1 ? bySeat.get(seatCandidate) : undefined) ??
      (ignKey ? byIgn.get(ignKey) : undefined);

    if (!target) {
      unmatchedCount += 1;
      continue;
    }

    const kills = Math.min(200, toNonNegativeInt(entry.kills ?? entry.kill ?? entry.k) ?? 0);
    const explicitReward = toNonNegativeInt(
      entry.prize ?? entry.reward ?? entry.tokens ?? entry.amount ?? entry.rewardTokens ?? entry.winning_tokens
    );
    const computedReward = explicitReward !== null ? explicitReward : kills * Math.max(0, perKillRate);
    const rewardTokens = Math.min(10_000, Math.max(0, computedReward));

    matchedMap.set(target.registrationId, {
      registrationId: target.registrationId,
      kills,
      rewardTokens,
    });
  }

  if (matchedMap.size === 0) {
    return {
      ok: false,
      error: 'Could not match any joined player by UID, Seat #, or IGN from the JSON.',
    };
  }

  return {
    ok: true,
    matched: Array.from(matchedMap.values()),
    unmatchedCount,
  };
}

/**
 * File: src/lib/tournaments/prize-calculator.ts
 * Purpose: Core library utility (tournaments) providing security, caching, external API, or validation primitives.
 * Exports: PrizeRecommendation, getRecommendedRoomSlots, sanitizeMatchSlotCount, getEstimatedPlayersCou...
 * Key internal imports: @/types/database.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { GameMode, TournamentMode } from '@/types/database';

export interface PrizeRecommendation {
  payingSlots: number;
  totalPlayers: number;
  totalCollected: number;
  marginPercent: number;
  ownerProfitTokens: number;
  recommendedPrizePool: number;
  perKillTokens: number;
  estimatedMaxKillPool: number;
  realizedMarginPercent: number;
  splitSummary: string;
}

/**
 * Returns authentic Free Fire custom room slot counts so 1v1 stays 2 players,
 * 2v2 stays 4 players, and 4v4 stays 8 players (or 2 full-team slots).
 */
export function getRecommendedRoomSlots(
  mode: TournamentMode,
  gameMode: GameMode,
  isTeamVsTeam = false
): number {
  if (isTeamVsTeam) return 2;

  const isCloseCombat = gameMode === 'cs_rank' || gameMode === 'clash_squad' || gameMode === 'custom';
  if (mode === 'solo') return isCloseCombat ? 2 : 46;
  if (mode === 'duo') return isCloseCombat ? 4 : 23;
  if (mode === 'squad') return isCloseCombat ? 8 : 12;
  return 8;
}

/**
 * Enforces authentic Free Fire room capacities:
 * - Team vs Team: 2 full team slots
 * - Close combat (1v1 / 2v2 / 4v4 / CS / Custom): 2 (solo), 4 (duo), 8 (squad)
 * - Battle Royale: 2..48 slots (default 48 / 24 / 12)
 */
export function sanitizeMatchSlotCount({
  mode,
  gameMode,
  isTeamVsTeam = false,
  requestedSlots,
}: {
  mode: TournamentMode;
  gameMode: GameMode;
  isTeamVsTeam?: boolean;
  requestedSlots?: number;
}): number {
  if (isTeamVsTeam) return 2;

  const isCloseCombat = gameMode === 'cs_rank' || gameMode === 'clash_squad' || gameMode === 'custom';
  if (isCloseCombat) {
    if (mode === 'solo') return 2;
    if (mode === 'duo') return 4;
    if (mode === 'squad') return 8;
    const raw = Math.round(Number(requestedSlots) || 8);
    const bounded = Math.min(8, Math.max(2, raw));
    return bounded % 2 === 0 ? bounded : bounded + 1;
  }

  const fallback = getRecommendedRoomSlots(mode, gameMode, false);
  const raw = Math.round(Number(requestedSlots) || fallback);
  return Math.min(49, Math.max(2, raw));
}

export function getEstimatedPlayersCount(
  mode: TournamentMode,
  maximumSlots: number,
  isTeamVsTeam = false,
  customTeamSize = 4,
  gameMode?: GameMode
): number {
  const safeSlots = Math.max(1, maximumSlots);
  const isBrRoom = gameMode === 'br_rank' || gameMode === 'battle_royale';
  if (isTeamVsTeam) {
    const teamSize = mode === 'duo' ? 2 : mode === 'solo' ? 1 : Math.max(1, customTeamSize || 4);
    return safeSlots * teamSize;
  }
  if (isBrRoom) {
    const teamSize = mode === 'duo' ? 2 : mode === 'solo' ? 1 : Math.max(1, customTeamSize || 4);
    return teamSize > 1 ? Math.min(46, safeSlots * teamSize) : Math.min(46, safeSlots);
  }
  return safeSlots;
}

/**
 * Calculates winner prize pool from Entry Fee & Slots while retaining configurable owner profit margin (0%–30%).
 */
export function calculatePrizeRecommendation({
  entryFee,
  maximumSlots,
  mode,
  gameMode,
  isTeamVsTeam = false,
  customTeamSize = 4,
  marginPercent = 4,
  perKillTokens = 0,
}: {
  entryFee: number;
  maximumSlots: number;
  mode: TournamentMode;
  gameMode: GameMode;
  isTeamVsTeam?: boolean;
  customTeamSize?: number;
  marginPercent?: number;
  perKillTokens?: number;
}): PrizeRecommendation {
  const safeFee = Math.max(0, Math.round(entryFee || 0));
  const payingSlots = Math.max(1, Math.round(maximumSlots || 1));
  const totalPlayers = getEstimatedPlayersCount(mode, payingSlots, isTeamVsTeam, customTeamSize, gameMode);
  const rawMargin = Number.isFinite(Number(marginPercent)) ? Number(marginPercent) : 4;
  const clampedMargin = Math.min(30, Math.max(0, rawMargin));
  const safePerKill = Math.max(0, Math.round(perKillTokens || 0));
  const estimatedMaxKillPool = Math.max(0, totalPlayers - 1) * safePerKill;

  const totalCollected = safeFee * payingSlots;
  if (totalCollected <= 0) {
    return {
      payingSlots,
      totalPlayers,
      totalCollected: 0,
      marginPercent: clampedMargin,
      ownerProfitTokens: 0,
      recommendedPrizePool: safePerKill > 0 ? estimatedMaxKillPool : 100,
      perKillTokens: safePerKill,
      estimatedMaxKillPool,
      realizedMarginPercent: 0,
      splitSummary:
        safePerKill > 0
          ? `${safePerKill} A / Kill + Bonus Prize Pool`
          : 'Free Promotional Pool (Sponsor / Welcome Pool)',
    };
  }

  let ownerProfitTokens = clampedMargin === 0 ? 0 : Math.round((totalCollected * clampedMargin) / 100);
  if (clampedMargin > 0 && ownerProfitTokens < 1 && totalCollected >= 20) {
    ownerProfitTokens = 1;
  }
  const recommendedPrizePool = Math.max(0, totalCollected - ownerProfitTokens);
  const realizedMarginPercent =
    totalCollected > 0 ? Number(((ownerProfitTokens / totalCollected) * 100).toFixed(1)) : 0;

  let splitSummary = `${recommendedPrizePool} A Prize Pool`;
  if (safePerKill > 0 && totalPlayers >= 12) {
    splitSummary = `${recommendedPrizePool} A Pool • +${safePerKill} A / Kill`;
  } else if (!isTeamVsTeam && payingSlots > 8) {
    const first = Math.round(recommendedPrizePool * 0.5);
    const second = Math.round(recommendedPrizePool * 0.3);
    const third = Math.max(0, recommendedPrizePool - first - second);
    splitSummary = `${recommendedPrizePool} A Pool (#1: ${first} • #2: ${second} • #3: ${third})`;
  } else if (!isTeamVsTeam && payingSlots >= 4) {
    splitSummary = `${recommendedPrizePool} A Winning Team Pool`;
  }

  return {
    payingSlots,
    totalPlayers,
    totalCollected,
    marginPercent: clampedMargin,
    ownerProfitTokens,
    recommendedPrizePool,
    perKillTokens: safePerKill,
    estimatedMaxKillPool,
    realizedMarginPercent,
    splitSummary,
  };
}


export interface SideParticipantInput {
  registrationId: string;
  userId: string;
  seatNumber: number;
  playerIgn: string;
  playerUid: string;
  sideOverride?: 'A' | 'B';
}

interface SuggestedParticipantPayout {
  registrationId: string;
  userId: string;
  seatNumber: number;
  side: 'A' | 'B';
  rank: number;
  playerIgn: string;
  playerUid: string;
  suggestedTokens: number;
}

export interface SideWinnerSplitResult {
  totalCollected: number;
  ownerMarginPercent: number;
  ownerBenefitTokens: number;
  distributablePool: number;
  payouts: SuggestedParticipantPayout[];
}

export type WinnerSplitPreset = 'side_a' | 'side_b' | 'even_all' | 'top_3_br';

export function resolveSeatSide(seatNumber: number, override?: 'A' | 'B'): 'A' | 'B' {
  if (override === 'A' || override === 'B') return override;
  return seatNumber % 2 === 1 ? 'A' : 'B';
}

/**
 * Computes auto-suggested winning token payouts for entered players using actual
 * collected entry fees and configurable Admin Margin %, ready for manual editing.
 */
export function computeSideWinnerSplits(params: {
  participants: SideParticipantInput[];
  entryFee: number;
  ownerMarginPercent?: number;
  preset?: WinnerSplitPreset;
  totalPoolOverride?: number;
}): SideWinnerSplitResult {
  const safeMargin = Math.min(30, Math.max(0, Number(params.ownerMarginPercent ?? 4)));
  const safeEntry = Math.max(0, Math.round(Number(params.entryFee || 0)));
  const ordered = [...params.participants].sort((a, b) => a.seatNumber - b.seatNumber);

  const computedCollected = ordered.length * safeEntry;
  const totalCollected =
    typeof params.totalPoolOverride === 'number' && Number.isFinite(params.totalPoolOverride) && params.totalPoolOverride >= 0
      ? Math.round(params.totalPoolOverride)
      : computedCollected;

  const ownerBenefitTokens = Math.round((totalCollected * safeMargin) / 100);
  const distributablePool = Math.max(0, totalCollected - ownerBenefitTokens);
  const preset = params.preset ?? 'side_a';

  const payouts: SuggestedParticipantPayout[] = ordered.map((p, idx) => ({
    registrationId: p.registrationId,
    userId: p.userId,
    seatNumber: p.seatNumber,
    side: resolveSeatSide(p.seatNumber, p.sideOverride),
    rank: idx + 1,
    playerIgn: p.playerIgn,
    playerUid: p.playerUid,
    suggestedTokens: 0,
  }));

  if (payouts.length === 0 || distributablePool <= 0) {
    return {
      totalCollected,
      ownerMarginPercent: safeMargin,
      ownerBenefitTokens,
      distributablePool,
      payouts,
    };
  }

  if (preset === 'side_a' || preset === 'side_b') {
    const targetSide: 'A' | 'B' = preset === 'side_a' ? 'A' : 'B';
    const winners = payouts.filter((p) => p.side === targetSide);
    const recipients = winners.length > 0 ? winners : payouts;
    const base = Math.floor(distributablePool / recipients.length);
    const remainder = distributablePool - base * recipients.length;

    let winnerRank = 1;
    for (let i = 0; i < payouts.length; i += 1) {
      const isRecipient = recipients.some((r) => r.registrationId === payouts[i].registrationId);
      if (isRecipient) {
        payouts[i].rank = winnerRank;
        payouts[i].suggestedTokens = base + (winnerRank === 1 ? remainder : 0);
        winnerRank += 1;
      } else {
        payouts[i].rank = recipients.length + i + 1;
        payouts[i].suggestedTokens = 0;
      }
    }
  } else if (preset === 'even_all') {
    const base = Math.floor(distributablePool / payouts.length);
    const remainder = distributablePool - base * payouts.length;
    for (let i = 0; i < payouts.length; i += 1) {
      payouts[i].rank = i + 1;
      payouts[i].suggestedTokens = base + (i === 0 ? remainder : 0);
    }
  } else {
    // top_3_br: 50% / 30% / 20% for 3+, 60% / 40% for 2, 100% for 1 player
    const weights =
      payouts.length === 1 ? [1] : payouts.length === 2 ? [0.6, 0.4] : [0.5, 0.3, 0.2];
    let assigned = 0;
    for (let i = 0; i < payouts.length; i += 1) {
      payouts[i].rank = i + 1;
      if (i < weights.length) {
        const val = Math.floor(distributablePool * weights[i]);
        payouts[i].suggestedTokens = val;
        assigned += val;
      } else {
        payouts[i].suggestedTokens = 0;
      }
    }
    const leftOver = distributablePool - assigned;
    if (leftOver > 0 && payouts[0]) {
      payouts[0].suggestedTokens += leftOver;
    }
  }

  return {
    totalCollected,
    ownerMarginPercent: safeMargin,
    ownerBenefitTokens,
    distributablePool,
    payouts,
  };
}

/**
 * Evenly distributes an integer token pool across the selected winning IDs,
 * placing any rounding remainder on the first winner.
 */
export function distributePoolAcrossWinners(
  poolTokens: number,
  winnerIds: string[]
): Record<string, number> {
  const safePool = Math.max(0, Math.round(Number(poolTokens || 0)));
  const uniqueIds = Array.from(new Set(winnerIds.filter(Boolean)));
  const result: Record<string, number> = {};
  if (uniqueIds.length === 0 || safePool <= 0) {
    for (const id of uniqueIds) result[id] = 0;
    return result;
  }
  const base = Math.floor(safePool / uniqueIds.length);
  const remainder = safePool - base * uniqueIds.length;
  uniqueIds.forEach((id, idx) => {
    result[id] = base + (idx === 0 ? remainder : 0);
  });
  return result;
}

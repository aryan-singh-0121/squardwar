import type { GameMode, TournamentMode } from '@/types/database';

export interface PrizeRecommendation {
  payingSlots: number;
  totalPlayers: number;
  totalCollected: number;
  marginPercent: number;
  ownerProfitTokens: number;
  recommendedPrizePool: number;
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
  if (mode === 'solo') return isCloseCombat ? 2 : 48;
  if (mode === 'duo') return isCloseCombat ? 4 : 24;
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
  return Math.min(48, Math.max(2, raw));
}

export function getEstimatedPlayersCount(
  mode: TournamentMode,
  maximumSlots: number,
  isTeamVsTeam = false,
  customTeamSize = 4
): number {
  const safeSlots = Math.max(1, maximumSlots);
  if (isTeamVsTeam) {
    const teamSize = mode === 'duo' ? 2 : mode === 'solo' ? 1 : Math.max(1, customTeamSize || 4);
    return safeSlots * teamSize;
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
  gameMode: _gameMode,
  isTeamVsTeam = false,
  customTeamSize = 4,
  marginPercent = 4,
}: {
  entryFee: number;
  maximumSlots: number;
  mode: TournamentMode;
  gameMode: GameMode;
  isTeamVsTeam?: boolean;
  customTeamSize?: number;
  marginPercent?: number;
}): PrizeRecommendation {
  const safeFee = Math.max(0, Math.round(entryFee || 0));
  const payingSlots = Math.max(1, Math.round(maximumSlots || 1));
  const totalPlayers = getEstimatedPlayersCount(mode, payingSlots, isTeamVsTeam, customTeamSize);
  const rawMargin = Number.isFinite(Number(marginPercent)) ? Number(marginPercent) : 4;
  const clampedMargin = Math.min(30, Math.max(0, rawMargin));

  const totalCollected = safeFee * payingSlots;
  if (totalCollected <= 0) {
    return {
      payingSlots,
      totalPlayers,
      totalCollected: 0,
      marginPercent: clampedMargin,
      ownerProfitTokens: 0,
      recommendedPrizePool: 100,
      realizedMarginPercent: 0,
      splitSummary: 'Free Promotional Pool (Sponsor / Welcome Pool)',
    };
  }

  let ownerProfitTokens = clampedMargin === 0 ? 0 : Math.round((totalCollected * clampedMargin) / 100);
  if (clampedMargin > 0 && ownerProfitTokens < 1 && totalCollected >= 20) {
    ownerProfitTokens = 1;
  }
  const recommendedPrizePool = Math.max(0, totalCollected - ownerProfitTokens);
  const realizedMarginPercent =
    totalCollected > 0 ? Number(((ownerProfitTokens / totalCollected) * 100).toFixed(1)) : 0;

  let splitSummary = `${recommendedPrizePool} A Tokens Winner Takes All`;
  if (!isTeamVsTeam && payingSlots > 8) {
    const first = Math.round(recommendedPrizePool * 0.5);
    const second = Math.round(recommendedPrizePool * 0.3);
    const third = Math.max(0, recommendedPrizePool - first - second);
    splitSummary = `${recommendedPrizePool} A Tokens (#1: ${first} • #2: ${second} • #3: ${third})`;
  } else if (!isTeamVsTeam && payingSlots >= 4) {
    const first = Math.round(recommendedPrizePool * 0.75);
    const mvp = Math.max(0, recommendedPrizePool - first);
    splitSummary = `${recommendedPrizePool} A Tokens (Winning Side: ${first} • Top Kills/MVP: ${mvp})`;
  }

  return {
    payingSlots,
    totalPlayers,
    totalCollected,
    marginPercent: clampedMargin,
    ownerProfitTokens,
    recommendedPrizePool,
    realizedMarginPercent,
    splitSummary,
  };
}

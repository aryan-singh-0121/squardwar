/**
 * File: src/components/admin/finance/types.ts
 * Kya Kam Hai (Job): Admin Console component (types) managing tournament/match/player/finance operations.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow, Validated image upload & R2/Supabase media storage.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: SimplePlayerOption, SimpleTournamentOption, EnrichedWithdrawal, EnrichedTopup, MatchEntrySummary, uploadAdminFinanceImage.
 * Dependencies: @/lib/utilities/upload-client, @/types/database.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { uploadSecureImage } from '@/lib/utilities/upload-client';
import type { WalletTopupRequest, WithdrawalRequest } from '@/types/database';

export type SimplePlayerOption = {
  id: string;
  username: string;
  game_nickname: string | null;
};

export type SimpleTournamentOption = {
  id: string;
  title_en: string;
  winning_prize_tokens?: number | null;
};

export type EnrichedWithdrawal = WithdrawalRequest & {
  profiles: { username: string; game_nickname: string | null } | null;
};

export type EnrichedTopup = WalletTopupRequest & {
  profiles: { username: string; game_nickname: string | null } | null;
};

export type MatchEntrySummary = {
  id: string;
  tournament_id: string;
  status: string;
  payment_status: string;
  payment_amount: number | null;
  payment_reference: string | null;
  submitted_ff_ign: string | null;
  submitted_at: string;
  tournaments: { title_en: string } | Array<{ title_en: string }> | null;
};

export async function uploadAdminFinanceImage(
  file: File,
  folder: string
): Promise<{ publicUrl: string | null; error: string | null }> {
  const { data, error } = await uploadSecureImage({
    bucket: 'match-assets',
    folder,
    file,
  });
  return {
    publicUrl: data?.publicUrl ?? null,
    error: error ?? (data ? null : 'Upload failed'),
  };
}

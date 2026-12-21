/**
 * File: src/features/tournaments/player-reports.ts
 * Purpose: Backend domain service module for tournaments business logic and data orchestration.
 * Exports: PlayerReportCategory, PlayerReportRecord, REPORT_DELAY_AFTER_START_MS, isReportWindowOpen, s...
 * DB tables: player_reports.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import crypto from 'node:crypto';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { readAnnouncementMarker, writeAnnouncementMarker } from '@/features/admin/marker-store';

const SYSTEM_PLAYER_REPORTS_MARKER = '__ARENAX_PLAYER_REPORTS_V1__';

export type PlayerReportCategory =
  | 'cheating_hack'
  | 'teaming_unfair'
  | 'abusive_behavior'
  | 'fake_uid_impersonation'
  | 'no_show_griefing'
  | 'other';

export interface PlayerReportRecord {
  id: string;
  tournamentId: string;
  tournamentTitle: string;
  matchId: string | null;
  reporterUserId: string;
  reporterUsername: string;
  reportedUserId: string;
  reportedUsername: string;
  reportedSeatNumber: number | null;
  reportedFfUid: string;
  reportedFfIgn: string;
  reasonCategory: PlayerReportCategory;
  reasonDetail: string;
  status: 'open' | 'reviewed' | 'action_taken' | 'dismissed';
  adminNote: string | null;
  createdAt: string;
}

export const REPORT_DELAY_AFTER_START_MS = 10 * 60_000;

export function isReportWindowOpen(startAtIso: string | null | undefined, nowMs = Date.now()): boolean {
  if (!startAtIso) return false;
  const startMs = Date.parse(startAtIso);
  if (!Number.isFinite(startMs)) return false;
  return nowMs >= startMs + REPORT_DELAY_AFTER_START_MS;
}

async function readReportsStore(): Promise<{
  recordId: string | null;
  reports: PlayerReportRecord[];
}> {
  const { recordId, data } = await readAnnouncementMarker<PlayerReportRecord[]>(
    SYSTEM_PLAYER_REPORTS_MARKER,
    []
  );
  return { recordId, reports: Array.isArray(data) ? data : [] };
}

async function writeReportsStore(recordId: string | null, reports: PlayerReportRecord[]): Promise<void> {
  await writeAnnouncementMarker(SYSTEM_PLAYER_REPORTS_MARKER, recordId, reports.slice(0, 500));
}

export async function submitPlayerReportRecord(input: {
  tournamentId: string;
  tournamentTitle: string;
  matchId?: string | null;
  reporterUserId: string;
  reporterUsername: string;
  reportedUserId: string;
  reportedUsername: string;
  reportedSeatNumber?: number | null;
  reportedFfUid?: string;
  reportedFfIgn?: string;
  reasonCategory: PlayerReportCategory;
  reasonDetail: string;
}): Promise<{ ok: true; report: PlayerReportRecord } | { ok: false; error: string; duplicate?: boolean }> {
  const { recordId, reports } = await readReportsStore();

  const existingDup = reports.find(
    (r) =>
      r.tournamentId === input.tournamentId &&
      r.reporterUserId === input.reporterUserId &&
      r.reportedUserId === input.reportedUserId
  );
  if (existingDup) {
    return {
      ok: false,
      duplicate: true,
      error: 'You have already reported this player for this tournament.',
    };
  }

  const record: PlayerReportRecord = {
    id: crypto.randomUUID(),
    tournamentId: input.tournamentId,
    tournamentTitle: input.tournamentTitle,
    matchId: input.matchId ?? null,
    reporterUserId: input.reporterUserId,
    reporterUsername: input.reporterUsername,
    reportedUserId: input.reportedUserId,
    reportedUsername: input.reportedUsername,
    reportedSeatNumber: input.reportedSeatNumber ?? null,
    reportedFfUid: input.reportedFfUid ?? '',
    reportedFfIgn: input.reportedFfIgn ?? '',
    reasonCategory: input.reasonCategory,
    reasonDetail: input.reasonDetail,
    status: 'open',
    adminNote: null,
    createdAt: new Date().toISOString(),
  };

  // Also try native SQL table if migration 0030 has been applied
  const admin = createServiceRoleSupabaseClient();
  if (admin && !process.env.VITEST) {
    try {
      await admin.from('player_reports').insert({
        id: record.id,
        tournament_id: record.tournamentId,
        match_id: record.matchId,
        reporter_user_id: record.reporterUserId,
        reported_user_id: record.reportedUserId,
        reported_seat_number: record.reportedSeatNumber,
        reported_ff_uid: record.reportedFfUid,
        reported_ff_ign: record.reportedFfIgn,
        reason_category: record.reasonCategory,
        reason_detail: record.reasonDetail,
        status: 'open',
      });
    } catch {
      // Table may not be migrated yet; fallback announcement store below always persists reliably
    }
  }

  await writeReportsStore(recordId, [record, ...reports]);
  return { ok: true, report: record };
}

export async function listReporterTargetsForTournament(
  tournamentId: string,
  reporterUserId: string
): Promise<string[]> {
  const { reports } = await readReportsStore();
  return reports
    .filter((r) => r.tournamentId === tournamentId && r.reporterUserId === reporterUserId)
    .map((r) => r.reportedUserId);
}

export async function listPlayerReportsForUser(userId: string): Promise<{
  submittedByUser: PlayerReportRecord[];
  againstUser: PlayerReportRecord[];
}> {
  const { reports } = await readReportsStore();
  return {
    submittedByUser: reports.filter((r) => r.reporterUserId === userId),
    againstUser: reports.filter((r) => r.reportedUserId === userId),
  };
}

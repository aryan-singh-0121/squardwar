'use client';

/**
 * File: src/components/admin/tournament-manager.tsx
 * Kya Kam Hai (Job): Admin Console component (tournament-manager) managing tournament/match/player/finance operations.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Match countdown HUD & IST start-time scheduler, Validated image upload & R2/Supabase media storage.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: AdminTournamentManager.
 * Endpoints: /api/v1/tournaments, /api/v1/admin/matches/pause.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { toast } from 'sonner';
import { Plus, Copy, Trash2, Upload, Coins, Zap, KeyRound, Pencil, Trophy, PauseCircle, PlayCircle, Play, ListChecks, Save, Users, Swords, ChevronDown, X, FileText, ShieldCheck } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import {
  isTournamentDeleteRefundEligible,
  isTournamentPostStartLocked,
  resolveEffectiveTournamentStatus,
  slugify,
} from '@/lib/utilities/cn';
import { ARENAX_POSTER_PRESETS } from '@/lib/utilities/posters';
import type { PauseStateEntry } from '@/features/tournaments/pause-state';
import {
  QuickDateTimePicker,
  formatLocalInput,
  formatLocalInputFromIso,
} from '@/components/admin/quick-datetime-picker';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';

const DeclareWinnersPanel = dynamic(
  () => import('@/components/admin/declare-winners-panel').then((m) => m.DeclareWinnersPanel),
  { ssr: false }
);
const TournamentInspectConsole = dynamic(
  () => import('@/components/admin/tournament-inspect-console').then((m) => m.TournamentInspectConsole),
  { ssr: false }
);
import {
  calculatePrizeRecommendation,
  getRecommendedRoomSlots,
  sanitizeMatchSlotCount,
} from '@/lib/tournaments/prize-calculator';
import type { GameMode, Tournament, TournamentMode } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const PAID_MATCH_TEMPLATES: Array<{
  label: string;
  titleEn: string;
  titleHi: string;
  mode: TournamentMode;
  gameMode: GameMode;
  map: string;
  slots: number;
  entryFee: number;
  prizeTokens: number;
  perKillTokens?: number;
  isTvT: boolean;
  banner: string;
  highlightsEn: string;
  rewardEn: string;
}> = [
  {
    label: '1 VS 1',
    titleEn: '1v1 Custom Iron Cage',
    titleHi: '1v1 कस्टम आयरन केज',
    mode: 'solo',
    gameMode: 'custom',
    map: 'Lone Wolf',
    slots: 2,
    entryFee: 50,
    prizeTokens: 96,
    isTvT: false,
    banner: '/images/posters/lone-wolf-1v1.webp',
    highlightsEn: '1 vs 1 Custom Room (2 Players)',
    rewardEn: '96 A Prize Pool (Winner Takes All)',
  },
  {
    label: '2 VS 2',
    titleEn: '2v2 Custom Clash Room',
    titleHi: '2v2 कस्टम क्लैश रूम',
    mode: 'duo',
    gameMode: 'custom',
    map: 'Bermuda Clash',
    slots: 4,
    entryFee: 50,
    prizeTokens: 192,
    isTvT: false,
    banner: '/images/posters/clash-squad.webp',
    highlightsEn: '2 vs 2 Custom Clash (4 Players)',
    rewardEn: '192 A Winning Side Pool',
  },
  {
    label: '4 VS 4',
    titleEn: '4v4 Clash Squad Redzone',
    titleHi: '4v4 क्लैश स्क्वाड रेडज़ोन',
    mode: 'squad',
    gameMode: 'cs_rank',
    map: 'Bermuda Clash',
    slots: 8,
    entryFee: 100,
    prizeTokens: 768,
    isTvT: false,
    banner: '/images/posters/mill-warehouse-cs.webp',
    highlightsEn: '4 vs 4 Clash Squad (8 Players)',
    rewardEn: '768 A Winning Team Pool',
  },
  {
    label: 'Solo BR',
    titleEn: 'Solo BR Bermuda Cup',
    titleHi: 'सोलो BR बरमूडा कप',
    mode: 'solo',
    gameMode: 'br_rank',
    map: 'Bermuda',
    slots: 46,
    entryFee: 20,
    prizeTokens: 883,
    perKillTokens: 10,
    isTvT: false,
    banner: '/images/posters/clock-tower-rush.webp',
    highlightsEn: '46 Players Solo BR • Per Kill + Booyah Pool',
    rewardEn: '883 A Pool • +10 A / Kill',
  },
  {
    label: 'Duo BR',
    titleEn: 'Duo BR Kalahari Cup',
    titleHi: 'डुओ BR कालाहारी कप',
    mode: 'duo',
    gameMode: 'br_rank',
    map: 'Kalahari',
    slots: 23,
    entryFee: 40,
    prizeTokens: 883,
    perKillTokens: 10,
    isTvT: false,
    banner: '/images/posters/mars-electric-br.webp',
    highlightsEn: '46 Players (23 Duo Teams • 1 Pays)',
    rewardEn: '883 A Pool • +10 A / Kill',
  },
  {
    label: 'Squad BR',
    titleEn: 'Squad BR Purgatory Cup',
    titleHi: 'स्क्वाड BR पर्गेटरी कप',
    mode: 'squad',
    gameMode: 'br_rank',
    map: 'Purgatory',
    slots: 12,
    entryFee: 80,
    prizeTokens: 922,
    perKillTokens: 12,
    isTvT: false,
    banner: '/images/posters/bimasakti-drop.webp',
    highlightsEn: '46 Players (12 Squad Teams • 1 Pays)',
    rewardEn: '922 A Pool • +12 A / Kill',
  },
];

function buildPresetSchedule() {
  const now = Date.now();
  const cleanMatchStartMs = Math.ceil((now + 60 * 60_000) / 300_000) * 300_000;
  return {
    suffix: String(now).slice(-4),
    regStartIso: formatLocalInput(now),
    regEndIso: formatLocalInput(cleanMatchStartMs),
    matchStartIso: formatLocalInput(cleanMatchStartMs),
  };
}

export function AdminTournamentManager({
  tournaments,
  roomCredentialsByTournament = {},
  pauseStatesMap = {},
  confirmedStatsByTournament = {},
}: {
  tournaments: Tournament[];
  roomCredentialsByTournament?: Record<
    string,
    {
      matchId: string;
      room_id: string;
      room_password: string;
      releaseMode?: 'now' | 'before_match';
      minutesBefore?: number;
    }
  >;
  pauseStatesMap?: Record<string, PauseStateEntry>;
  confirmedStatsByTournament?: Record<string, { joinedCount: number; totalCollected: number }>;
}) {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<'create' | 'list'>('create');
  const [winnerTarget, setWinnerTarget] = useState<Tournament | null>(null);
  const [inspectTargetId, setInspectTargetId] = useState<string | null>(null);
  const [pauseTarget, setPauseTarget] = useState<Tournament | null>(null);
  const [pauseReason, setPauseReason] = useState('');
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [titleEn, setTitleEn] = useState('');
  const [slug, setSlug] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [mode, setMode] = useState<TournamentMode>('squad');
  const [customTeamSize, setCustomTeamSize] = useState(4);
  const [isTeamVsTeam, setIsTeamVsTeam] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>('cs_rank');
  const [map, setMap] = useState('Bermuda');
  const [status, setStatus] = useState<Tournament['status']>('draft');
  const [maximumSlots, setMaximumSlots] = useState(8);
  const [entryFee, setEntryFee] = useState(50);
  const [winningPrizeTokens, setWinningPrizeTokens] = useState(384);
  const [perKillTokens, setPerKillTokens] = useState(0);
  const [ownerMarginPct, setOwnerMarginPct] = useState<number>(4);
  const [autoRecommendPrize, setAutoRecommendPrize] = useState(true);

  const prizeAdvice = calculatePrizeRecommendation({
    entryFee,
    maximumSlots,
    mode,
    gameMode,
    isTeamVsTeam,
    customTeamSize,
    marginPercent: ownerMarginPct,
    perKillTokens,
  });

  const suggestedBrPerKill =
    (gameMode === 'br_rank' || gameMode === 'battle_royale') && prizeAdvice.totalCollected > 0
      ? Math.max(1, Math.floor((prizeAdvice.recommendedPrizePool * 0.5) / Math.max(1, prizeAdvice.totalPlayers - 1)))
      : 0;

  const liveOwnerProfit =
    prizeAdvice.totalCollected > 0 ? prizeAdvice.totalCollected - (Number(winningPrizeTokens) || 0) : 0;
  const liveOwnerMarginPct =
    prizeAdvice.totalCollected > 0
      ? Number(((liveOwnerProfit / prizeAdvice.totalCollected) * 100).toFixed(1))
      : 0;

  const syncRecommendedValues = (next: {
    fee?: number;
    slots?: number;
    m?: TournamentMode;
    gm?: GameMode;
    tvt?: boolean;
    teamSize?: number;
    margin?: number;
    force?: boolean;
  }) => {
    const useAuto = next.force ?? autoRecommendPrize;
    if (!useAuto) return;
    const nextGm = next.gm ?? gameMode;
    const isNextBr = nextGm === 'br_rank' || nextGm === 'battle_royale';
    const advice = calculatePrizeRecommendation({
      entryFee: next.fee ?? entryFee,
      maximumSlots: next.slots ?? maximumSlots,
      mode: next.m ?? mode,
      gameMode: nextGm,
      isTeamVsTeam: next.tvt ?? isTeamVsTeam,
      customTeamSize: next.teamSize ?? customTeamSize,
      marginPercent: next.margin ?? ownerMarginPct,
      perKillTokens,
    });
    setWinningPrizeTokens(advice.recommendedPrizePool);
    const nextPerKill = isNextBr
      ? perKillTokens > 0
        ? perKillTokens
        : advice.totalCollected > 0
          ? Math.max(1, Math.floor((advice.recommendedPrizePool * 0.5) / Math.max(1, advice.totalPlayers - 1)))
          : 0
      : 0;
    setPerKillTokens(nextPerKill);
    setRewardEn(advice.splitSummary);
  };
  const [iconUrl, setIconUrl] = useState('');
  const [highlightsEn, setHighlightsEn] = useState('');
  const [registrationStart, setRegistrationStart] = useState(() => formatLocalInput(Date.now()));
  const [startAt, setStartAt] = useState(() =>
    formatLocalInput(Math.ceil((Date.now() + 60 * 60_000) / 900_000) * 900_000)
  );
  const [rulesEn, setRulesEn] = useState('');
  const [rewardEn, setRewardEn] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);
  const [autoCreateMatch, setAutoCreateMatch] = useState(true);
  const [customRoomId, setCustomRoomId] = useState('');
  const [customRoomPassword, setCustomRoomPassword] = useState('');
  const [roomReleaseMode, setRoomReleaseMode] = useState<'now' | 'before_match'>('before_match');
  const [roomReleaseMinutesBefore, setRoomReleaseMinutesBefore] = useState(20);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [posterMenuOpen, setPosterMenuOpen] = useState(false);
  const [highlightInput, setHighlightInput] = useState('');
  const [ruleInput, setRuleInput] = useState('');
  const [showDescriptionBox, setShowDescriptionBox] = useState(false);
  const [showRulesBox, setShowRulesBox] = useState(false);

  useEffect(() => {
    const sync = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      clearTimeout(sync);
      clearInterval(interval);
    };
  }, []);

  const applyPaidTemplate = (tpl: (typeof PAID_MATCH_TEMPLATES)[number]) => {
    const { suffix, regStartIso, matchStartIso } = buildPresetSchedule();

    setEditingId(undefined);
    setTitleEn(`${tpl.titleEn} #${suffix}`);
    setSlug(`${slugify(tpl.titleEn)}-${suffix}`);
    setMode(tpl.mode);
    setCustomTeamSize(tpl.mode === 'solo' ? 1 : tpl.mode === 'duo' ? 2 : 4);
    setIsTeamVsTeam(tpl.isTvT);
    setGameMode(tpl.gameMode);
    setMap(tpl.map);
    setStatus('registration_open');
    setMaximumSlots(tpl.slots);
    setEntryFee(tpl.entryFee);
    setWinningPrizeTokens(tpl.prizeTokens);
    setPerKillTokens(tpl.perKillTokens ?? 0);
    setBannerUrl(tpl.banner);
    setHighlightsEn(tpl.highlightsEn);
    setDescriptionEn(`Pick your fixed room seat and join using A or AR Tokens. ${tpl.highlightsEn}.`);
    setRulesEn('1. Verified Free Fire IGN & UID mandatory.\n2. Seat choice is fixed once locked.\n3. Room ID & Password unlock before match start.');
    setRewardEn(tpl.rewardEn);
    setRegistrationStart(regStartIso);
    setStartAt(matchStartIso);
    setIsFeatured(true);
    setAutoCreateMatch(true);
    setCustomRoomId('');
    setCustomRoomPassword('');
    toast.success(`Loaded "${tpl.label}" preset!`);
  };

  const loadForEdit = (t: Tournament, duplicate = false) => {
    setEditingId(duplicate ? undefined : t.id);
    setTitleEn(duplicate ? `${t.title_en} Copy` : t.title_en);
    setSlug(duplicate ? `${t.slug}-copy-${tournaments.length + 1}` : t.slug);
    setDescriptionEn(t.description_en);
    setMode(t.mode);
    setCustomTeamSize(t.custom_team_size ?? 4);
    setIsTeamVsTeam(Boolean(t.is_team_vs_team));
    setGameMode(t.game_mode);
    setMap(t.map);
    setStatus(duplicate ? 'draft' : t.status);
    setMaximumSlots(t.maximum_slots);
    setEntryFee(t.entry_fee ?? 0);
    setWinningPrizeTokens(t.winning_prize_tokens ?? 0);
    setPerKillTokens(t.per_kill_tokens ?? 0);
    setIconUrl(t.icon_url ?? '');
    setHighlightsEn(t.highlights_en ?? '');
    setRegistrationStart(formatLocalInputFromIso(t.registration_start));
    setStartAt(formatLocalInputFromIso(t.start_at));
    setRulesEn(t.rules_en);
    setRewardEn(t.reward_description_en);
    setBannerUrl(t.banner_url ?? '');
    setIsFeatured(t.is_featured);
    const savedCreds = duplicate ? undefined : roomCredentialsByTournament[t.id];
    setCustomRoomId(savedCreds?.room_id ?? '');
    setCustomRoomPassword(savedCreds?.room_password ?? '');
    setRoomReleaseMode(savedCreds?.releaseMode ?? 'before_match');
    setRoomReleaseMinutesBefore(savedCreds?.minutesBefore ?? 20);
    setShowDescriptionBox(Boolean(t.description_en?.trim()));
    setShowRulesBox(Boolean(t.rules_en?.trim()));
    setInspectTargetId(null);
    setWinnerTarget(null);
    setActiveSection('create');
  };

  const uploadToBucket = async (
    file: File,
    bucket: 'tournament-banners' | 'match-assets',
    prefix: string,
    onDone: (url: string) => void
  ) => {
    const folder = bucket === 'match-assets' ? (prefix.includes('qr') ? 'qr-codes' : 'assets') : 'banners';
    const { data, error } = await uploadSecureImage({ bucket, folder, file });
    if (error || !data) {
      toast.error(error || 'Image upload failed');
      return;
    }
    onDone(data.publicUrl);
    toast.success('Image uploaded securely');
  };

  const saveTournamentPayload = async (overrideStatus?: Tournament['status']) => {
    setBusy(true);
    try {
      const resolvedStartIso = new Date(startAt).toISOString();
      const resolvedRegStartIso = editingId
        ? new Date(registrationStart).toISOString()
        : new Date().toISOString();
      const safeDesc =
        descriptionEn.trim() || `${titleEn.trim() || 'Squad War'} — ${map.trim() || 'Bermuda'} Free Fire Custom Room.`;
      const safeRules =
        rulesEn.trim() ||
        '1. Valid Free Fire IGN & UID mandatory.\n2. Seat choice locks automatically.\n3. Room ID & Password release before match start.';
      const res = await fetch('/api/v1/tournaments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId,
          slug: slug || slugify(titleEn),
          title_en: titleEn,
          title_hi: titleEn,
          description_en: safeDesc,
          description_hi: safeDesc,
          mode,
          custom_team_size: customTeamSize,
          is_team_vs_team: isTeamVsTeam,
          game_mode: gameMode,
          entry_fee: entryFee,
          winning_prize_tokens: winningPrizeTokens,
          per_kill_tokens: perKillTokens,
          payment_qr_url: null,
          icon_url: iconUrl || null,
          highlights_en: highlightsEn,
          highlights_hi: highlightsEn,
          map,
          status: overrideStatus ?? status,
          maximum_slots: maximumSlots,
          registration_start: resolvedRegStartIso,
          registration_end: resolvedStartIso,
          start_at: resolvedStartIso,
          rules_en: safeRules,
          rules_hi: safeRules,
          reward_description_en: rewardEn,
          reward_description_hi: rewardEn,
          banner_url: bannerUrl || null,
          is_featured: isFeatured,
          autoCreateMatch: !editingId && autoCreateMatch,
          room_id: customRoomId.trim() || undefined,
          room_password: customRoomPassword.trim() || undefined,
          roomReleaseMode,
          roomReleaseMinutesBefore,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save tournament');
        return;
      }
      toast.success(
        overrideStatus === 'draft'
          ? 'Tournament saved as Draft!'
          : editingId
            ? data.roomSaved
              ? 'Tournament & Custom Room ID/Password saved!'
              : 'Tournament saved!'
            : data.matchCreated
              ? data.roomSaved
                ? 'Tournament + Match #1 + Room ID/Password created!'
                : 'Tournament + Match #1 created!'
              : 'Tournament created!'
      );
      setEditingId(undefined);
      setCustomRoomId('');
      setCustomRoomPassword('');
      setActiveSection('list');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const startTournamentNow = async (t: Tournament) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/tournaments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: t.id, action: 'start_now' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not start tournament');
        return;
      }
      toast.success(
        `Started "${t.title_en}" now! Countdown set to 00h 00m${data.notifiedCount ? ` • ${data.notifiedCount} players notified` : ''}.`
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmState({
      title: editingId ? `Save Changes to "${titleEn}"?` : `Confirm & Create "${titleEn}"?`,
      description: `Status: ${status} • Slots: ${maximumSlots} • Entry: ${entryFee ? `₹${entryFee}` : 'FREE'}${customRoomId ? ` • Room ID: ${customRoomId}` : ''}`,
      confirmLabel: editingId ? 'Confirm & Save Changes' : 'Confirm & Create Tournament',
      variant: 'primary',
      onConfirm: async () => {
        await saveTournamentPayload();
      },
    });
  };

  const quickStatus = async (t: Tournament, nextStatus: Tournament['status']) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/tournaments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: t.id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not update status');
        if (res.status === 404) {
          router.refresh();
        }
      } else {
        toast.success(
          nextStatus === 'registration_open'
            ? 'Registration opened!'
            : nextStatus === 'registration_closed'
              ? 'Registration closed!'
              : `Status changed to ${nextStatus}`
        );
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const deleteTournament = async (id: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/tournaments?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not delete tournament');
        if (res.status === 404) router.refresh();
        return;
      }
      if (data.wasCompleted || data.hasRewards) {
        toast.success('Completed/rewarded tournament deleted cleanly (no tokens refunded or clawed back).');
      } else if (data.hasStarted || data.refundApplied === false) {
        toast.success('Started tournament deleted cleanly (match already started — no tokens refunded).');
      } else if (Number(data.refundedCount ?? 0) > 0) {
        toast.success(
          `Unplayed tournament deleted! Refunded ${data.refundedATokens ?? 0} A & ${data.refundedARTokens ?? 0} AR tokens to ${data.refundedCount} entries.`
        );
      } else {
        toast.success('Tournament deleted cleanly.');
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const togglePauseTournament = async (target: Tournament, shouldPause: boolean) => {
    if (shouldPause && pauseReason.trim().length < 3) {
      toast.error('Please enter a pause reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/matches/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'tournament',
          targetId: target.id,
          isPaused: shouldPause,
          reason: shouldPause ? pauseReason.trim() : 'Resumed',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not update pause state');
        return;
      }
      toast.success(shouldPause ? `Tournament paused (${pauseReason.trim()})` : 'Tournament resumed!');
      setPauseTarget(null);
      setPauseReason('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <LiveSyncListener
        targets={[{ table: 'tournaments' }, { table: 'matches' }, { table: 'registrations' }]}
        pollIntervalMs={20_000}
      />
      {/* 2-Section Separated Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setInspectTargetId(null);
              setWinnerTarget(null);
              setActiveSection('create');
            }}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              activeSection === 'create' && !inspectTargetId && !winnerTarget
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-900/75 text-slate-300 hover:border-cyan-400/50 hover:text-white'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>{editingId ? 'Editing Tournament' : 'Create Tournament'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setInspectTargetId(null);
              setWinnerTarget(null);
              setActiveSection('list');
            }}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              activeSection === 'list' && !inspectTargetId && !winnerTarget
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-900/75 text-slate-300 hover:border-cyan-400/50 hover:text-white'
            }`}
          >
            <ListChecks className="h-4 w-4 text-cyan-300" />
            <span>Created Tournaments ({tournaments.length})</span>
          </button>
        </div>
        <p className="text-xs text-slate-400">
          Declare Winners &bull; Release Tokens &bull; Pause with Reason &bull; Custom Room ID/Pass
        </p>
      </div>

      {(inspectTargetId || winnerTarget) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setInspectTargetId(null);
              setWinnerTarget(null);
              setActiveSection('list');
            }}
          >
            &larr; Back to Created Tournaments
          </Button>
          <span className="text-xs text-slate-400">
            Confirmed Players &amp; Tournament Match Console
          </span>
        </div>
      )}

      {inspectTargetId && (
        <TournamentInspectConsole
          tournamentId={inspectTargetId}
          onClose={() => setInspectTargetId(null)}
          onChanged={() => router.refresh()}
        />
      )}

      {winnerTarget && (
        <DeclareWinnersPanel
          tournamentId={winnerTarget.id}
          matchId={roomCredentialsByTournament[winnerTarget.id]?.matchId ?? null}
          title={winnerTarget.title_en}
          prizePool={winnerTarget.winning_prize_tokens ?? 0}
          perKillTokens={winnerTarget.per_kill_tokens ?? 0}
          maximumSlots={winnerTarget.maximum_slots}
          gameMode={winnerTarget.game_mode}
          customTeamSize={winnerTarget.custom_team_size ?? 1}
          isTeamVsTeam={Boolean(winnerTarget.is_team_vs_team)}
          onClose={() => setWinnerTarget(null)}
          onCompleted={() => {
            setWinnerTarget(null);
            router.refresh();
          }}
        />
      )}

      {!inspectTargetId && !winnerTarget && activeSection === 'create' && (
      <div className="mx-auto w-full max-w-4xl">
      <Card
        id="create-tournament-panel"
        className={editingId ? 'border-amber-400/60 ring-1 ring-amber-400/30' : ''}
      >
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-4">
          <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
            <Plus className="h-5 w-5 text-cyan-400" />
            <span>{editingId ? 'Edit Tournament' : 'Create Tournament'}</span>
          </CardTitle>
          {editingId && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditingId(undefined);
                setActiveSection('list');
              }}
            >
              Cancel Edit
            </Button>
          )}
        </CardHeader>
        <CardContent className="pt-5">
          {!editingId && (
            <div className="mb-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5">
              <p className="mb-2 flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
                <Zap className="h-3.5 w-3.5" />
                Select Match Mode Preset
              </p>
              <div className="flex flex-wrap gap-2">
                {PAID_MATCH_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyPaidTemplate(tpl)}
                    className="cursor-pointer rounded-lg border border-amber-400/40 bg-slate-950/85 px-3 py-1.5 text-xs font-bold text-amber-100 transition hover:border-amber-400 hover:bg-amber-500/20"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Tournament Title *</Label>
              <Input
                value={titleEn}
                onChange={(e) => {
                  setTitleEn(e.target.value);
                  if (!editingId) setSlug(slugify(e.target.value));
                }}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>URL Slug</Label>
              <Input value={slug} onChange={(e) => setSlug(slugify(e.target.value))} required />
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Tournament['status'])}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="draft">Draft</option>
                <option value="published">Published (Upcoming)</option>
                <option value="registration_open">Registration Open</option>
                <option value="registration_closed">Registration Closed</option>
                <option value="live">Live</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            {(() => {
              const unifiedKey =
                mode === 'custom'
                  ? 'custom'
                  : gameMode === 'br_rank' || gameMode === 'battle_royale'
                    ? mode === 'duo' || customTeamSize === 2
                      ? 'duo_br'
                      : mode === 'squad' || customTeamSize >= 4
                        ? 'squad_br'
                        : 'solo_br'
                    : mode === 'solo'
                      ? '1v1'
                      : mode === 'duo'
                        ? '2v2'
                        : '4v4';
              const applyUnifiedPreset = (key: string) => {
                if (key === '1v1') {
                  setMode('solo');
                  setGameMode('custom');
                  setCustomTeamSize(1);
                  setIsTeamVsTeam(false);
                  setMaximumSlots(2);
                  syncRecommendedValues({ m: 'solo', gm: 'custom', teamSize: 1, slots: 2, tvt: false });
                } else if (key === '2v2') {
                  setMode('duo');
                  setGameMode('custom');
                  setCustomTeamSize(2);
                  const slots = isTeamVsTeam ? 2 : 4;
                  setMaximumSlots(slots);
                  syncRecommendedValues({ m: 'duo', gm: 'custom', teamSize: 2, slots });
                } else if (key === '4v4') {
                  setMode('squad');
                  setGameMode('cs_rank');
                  setCustomTeamSize(4);
                  const slots = isTeamVsTeam ? 2 : 8;
                  setMaximumSlots(slots);
                  syncRecommendedValues({ m: 'squad', gm: 'cs_rank', teamSize: 4, slots });
                } else if (key === 'solo_br') {
                  setMode('solo');
                  setGameMode('br_rank');
                  setCustomTeamSize(1);
                  setIsTeamVsTeam(false);
                  setMaximumSlots(46);
                  syncRecommendedValues({ m: 'solo', gm: 'br_rank', teamSize: 1, slots: 46, tvt: false });
                } else if (key === 'duo_br') {
                  setMode('duo');
                  setGameMode('br_rank');
                  setCustomTeamSize(2);
                  setIsTeamVsTeam(false);
                  setMaximumSlots(23);
                  syncRecommendedValues({ m: 'duo', gm: 'br_rank', teamSize: 2, slots: 23, tvt: false });
                } else if (key === 'squad_br') {
                  setMode('squad');
                  setGameMode('br_rank');
                  setCustomTeamSize(4);
                  setIsTeamVsTeam(false);
                  setMaximumSlots(12);
                  syncRecommendedValues({ m: 'squad', gm: 'br_rank', teamSize: 4, slots: 12, tvt: false });
                } else {
                  setMode('custom');
                }
              };
              const editingRow = editingId ? tournaments.find((x) => x.id === editingId) : null;
              const editLockedPostStart =
                editingRow && nowMs > 0 ? isTournamentPostStartLocked(editingRow, nowMs) : false;

              return (
                <>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Match Mode (Auto sets exact player seats &amp; team join size)</Label>
                    <select
                      value={unifiedKey}
                      disabled={editLockedPostStart}
                      onChange={(e) => applyUnifiedPreset(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white disabled:opacity-60"
                    >
                      <option value="1v1">1 VS 1 (2 Players)</option>
                      <option value="2v2">2 VS 2 (4 Players)</option>
                      <option value="4v4">4 VS 4 Clash Squad (8 Players)</option>
                      <option value="solo_br">Solo BR (46 Players • 1 Player Joins)</option>
                      <option value="duo_br">Duo BR (46 Players • 23 Duo Teams • 1 Pays)</option>
                      <option value="squad_br">Squad BR (46 Players • 12 Squad Teams • 1 Pays)</option>
                      <option value="custom">Custom Size</option>
                    </select>
                  </div>

                  {unifiedKey === 'custom' && (
                    <>
                      <div className="space-y-1.5">
                        <Label>Game Mode</Label>
                        <select
                          value={gameMode}
                          onChange={(e) => setGameMode(e.target.value as GameMode)}
                          className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                        >
                          <option value="custom">Custom Room</option>
                          <option value="cs_rank">CS Rank</option>
                          <option value="br_rank">BR Rank</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label>Custom Team Size (Players per Slot)</Label>
                        <Input
                          type="number"
                          min={1}
                          max={12}
                          value={customTeamSize}
                          onChange={(e) => setCustomTeamSize(Number(e.target.value))}
                        />
                      </div>
                    </>
                  )}

                  {(gameMode === 'br_rank' || gameMode === 'battle_royale') && (
                    <div className="space-y-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 p-3 sm:col-span-2">
                      <Label className="text-xs font-bold uppercase tracking-wide text-cyan-200">
                        46-Player BR Team Join Size (1 Player Pays Entry for Whole Team)
                      </Label>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {[
                          { k: 'solo_br', title: '1 Player (Solo BR)', sub: '46 Slots • 1P Joins' },
                          { k: 'duo_br', title: '2 Players (Duo BR)', sub: '23 Duo Slots • 1 Pays' },
                          { k: 'squad_br', title: '4 Players (Squad BR)', sub: '12 Squad Slots • 1 Pays' },
                        ].map((opt) => {
                          const active = unifiedKey === opt.k;
                          return (
                            <button
                              key={opt.k}
                              type="button"
                              disabled={editLockedPostStart}
                              onClick={() => applyUnifiedPreset(opt.k)}
                              className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition ${
                                active
                                  ? 'border-cyan-300 bg-cyan-400 text-slate-950 shadow-sm'
                                  : 'border-white/15 bg-slate-950/85 text-slate-200 hover:border-cyan-400/60'
                              }`}
                            >
                              <p className="text-xs font-bold">{opt.title}</p>
                              <p className={`text-[11px] ${active ? 'text-slate-900' : 'text-slate-400'}`}>{opt.sub}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label>Map</Label>
                    <Input value={map} onChange={(e) => setMap(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label>
                      Total Players: {prizeAdvice.totalPlayers} • Room Slots ({customTeamSize}P/Slot)
                    </Label>
                    <Input
                      type="number"
                      min={2}
                      max={49}
                      readOnly={editLockedPostStart || unifiedKey !== 'custom'}
                      value={sanitizeMatchSlotCount({
                        mode,
                        gameMode,
                        isTeamVsTeam,
                        requestedSlots: maximumSlots,
                      })}
                      onChange={(e) => {
                        const val = sanitizeMatchSlotCount({
                          mode,
                          gameMode,
                          isTeamVsTeam,
                          requestedSlots: Number(e.target.value),
                        });
                        setMaximumSlots(val);
                        syncRecommendedValues({ slots: val });
                      }}
                      required
                    />
                  </div>

                  {gameMode !== 'br_rank' && gameMode !== 'battle_royale' && mode !== 'solo' && (
                    <div className="flex items-center sm:col-span-2">
                      <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-100">
                        <input
                          type="checkbox"
                          disabled={editLockedPostStart}
                          checked={isTeamVsTeam}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setIsTeamVsTeam(checked);
                            const nextSlots = checked ? 2 : getRecommendedRoomSlots(mode, gameMode, false);
                            setMaximumSlots(nextSlots);
                            syncRecommendedValues({ tvt: checked, m: mode, teamSize: customTeamSize, slots: nextSlots });
                          }}
                        />
                        <span>
                          Team vs Team 1-Pay (1 Captain pays &amp; fills full Team A or Team B roster)
                        </span>
                      </label>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label>Entry Fee (Tokens / 0 = Free){editLockedPostStart ? ' • Locked 8m+' : ''}</Label>
                    <Input
                      type="number"
                      min={0}
                      readOnly={editLockedPostStart}
                      value={entryFee}
                      onChange={(e) => {
                        if (editLockedPostStart) return;
                        const val = Number(e.target.value);
                        setEntryFee(val);
                        syncRecommendedValues({ fee: val });
                      }}
                    />
                  </div>
                </>
              );
            })()}
            <div className="space-y-1.5">
              <Label className="flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5">
                  <Coins className="h-3.5 w-3.5 text-amber-400" /> Winning Prize Pool (A Tokens)
                </span>
                <span className="font-mono text-[10px] text-emerald-300">
                  Rec: {prizeAdvice.recommendedPrizePool} A
                </span>
              </Label>
              <Input
                type="number"
                min={0}
                value={winningPrizeTokens}
                onChange={(e) => {
                  setAutoRecommendPrize(false);
                  setWinningPrizeTokens(Number(e.target.value));
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5">
                  <Swords className="h-3.5 w-3.5 text-cyan-400" /> Per Kill Prize (A Tokens / Kill)
                </span>
                {(gameMode === 'br_rank' || gameMode === 'battle_royale') && suggestedBrPerKill > 0 && (
                  <button
                    type="button"
                    onClick={() => setPerKillTokens(suggestedBrPerKill)}
                    className="cursor-pointer font-mono text-[10px] text-cyan-300 hover:underline"
                  >
                    Rec: {suggestedBrPerKill} A/Kill
                  </button>
                )}
              </Label>
              <Input
                type="number"
                min={0}
                max={1000}
                value={perKillTokens}
                onChange={(e) => setPerKillTokens(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>

            <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Label className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Owner Profit % (Direct Set)
                  </Label>
                  <div className="flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-slate-950 px-2.5 py-1">
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={0.5}
                      aria-label="Direct owner profit percentage"
                      value={ownerMarginPct}
                      onChange={(e) => {
                        const nextPct = Math.min(30, Math.max(0, Number(e.target.value) || 0));
                        setOwnerMarginPct(nextPct);
                        setAutoRecommendPrize(true);
                        syncRecommendedValues({ margin: nextPct, force: true });
                      }}
                      className="w-14 bg-transparent text-right font-mono text-sm font-bold text-emerald-300 focus:outline-none"
                    />
                    <span className="font-mono text-xs text-slate-400">%</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAutoRecommendPrize(true);
                      syncRecommendedValues({ margin: ownerMarginPct, force: true });
                    }}
                  >
                    Apply ({prizeAdvice.recommendedPrizePool} A)
                  </Button>
                </div>

                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoRecommendPrize}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAutoRecommendPrize(checked);
                      if (checked) syncRecommendedValues({ force: true });
                    }}
                  />
                  <span>Auto-Sync Pool</span>
                </label>
              </div>

              <div className="grid gap-2 text-[11px] sm:grid-cols-3">
                <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-slate-300">
                  <span className="text-slate-400">Collection:</span>{' '}
                  <strong className="font-mono text-white">{prizeAdvice.totalCollected} Tokens</strong>
                </div>
                <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-emerald-200">
                  <span className="text-emerald-300/80">Owner Profit:</span>{' '}
                  <strong className="font-mono text-emerald-300">
                    {liveOwnerProfit >= 0 ? `+${liveOwnerProfit}` : liveOwnerProfit} ({liveOwnerMarginPct}%)
                  </strong>
                </div>
                <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-amber-200">
                  <span className="text-amber-300/80">Player Pool:</span>{' '}
                  <strong className="font-mono text-amber-300">{winningPrizeTokens} A</strong>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Icon Image URL</Label>
              <div className="flex gap-2">
                <Input
                  value={iconUrl}
                  onChange={(e) => setIconUrl(e.target.value)}
                  placeholder="/icons/favicon.svg or upload icon"
                />
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-cyan-400">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Icon</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadToBucket(f, 'match-assets', 'icons/tr-icon', setIconUrl);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2 sm:col-span-2">
              <QuickDateTimePicker
                label="Match Start Time (Hours & Minutes)"
                value={startAt}
                onChange={setStartAt}
                accent="violet"
              />
            </div>

            <div className="relative space-y-2 sm:col-span-2">
              <Label>Tournament Poster ({ARENAX_POSTER_PRESETS.length} Presets or Custom Upload)</Label>
              {(() => {
                const selectedPreset = ARENAX_POSTER_PRESETS.find((p) => p.url === bannerUrl) ?? ARENAX_POSTER_PRESETS[0];
                return (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPosterMenuOpen((v) => !v)}
                        className="flex flex-1 min-w-[240px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-left transition hover:border-cyan-400"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <img
                            src={bannerUrl || selectedPreset.url}
                            alt={selectedPreset.label}
                            className="h-9 w-16 shrink-0 rounded-md border border-white/10 object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              {bannerUrl && !ARENAX_POSTER_PRESETS.some((p) => p.url === bannerUrl)
                                ? 'Custom Uploaded Poster'
                                : selectedPreset.label}
                            </p>
                            <p className="text-[10px] text-slate-400">Click to select poster image</p>
                          </div>
                        </div>
                        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${posterMenuOpen ? 'rotate-180' : ''}`} />
                      </button>

                      <label className="inline-flex h-[54px] cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs font-semibold text-slate-200 hover:border-cyan-400">
                        <Upload className="h-4 w-4 text-cyan-300" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) uploadToBucket(f, 'tournament-banners', 'banners/tr', setBannerUrl);
                          }}
                        />
                      </label>
                    </div>

                    {posterMenuOpen && (
                      <div className="grid max-h-64 gap-1.5 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-2 sm:grid-cols-2 shadow-2xl">
                        {ARENAX_POSTER_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setBannerUrl(preset.url);
                              setPosterMenuOpen(false);
                            }}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-1.5 text-left transition ${
                              bannerUrl === preset.url
                                ? 'border-cyan-400 bg-cyan-500/15'
                                : 'border-white/[0.06] hover:border-slate-600 hover:bg-slate-900'
                            }`}
                          >
                            <img src={preset.url} alt={preset.label} className="h-10 w-16 shrink-0 rounded object-cover" />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-white">{preset.label}</p>
                              <p className="truncate text-[10px] text-slate-400">{preset.modeLabel}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                />
                <span>Show on Homepage</span>
              </label>
              {!editingId && (
                <label className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
                  <input
                    type="checkbox"
                    checked={autoCreateMatch}
                    onChange={(e) => setAutoCreateMatch(e.target.checked)}
                  />
                  <span>Auto-Create Match #1</span>
                </label>
              )}
            </div>

            {(() => {
              const editingRow = editingId ? tournaments.find((x) => x.id === editingId) : null;
              const editLockedPostStart =
                editingRow && nowMs > 0 ? isTournamentPostStartLocked(editingRow, nowMs) : false;

              if (editLockedPostStart) {
                return (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 sm:col-span-2">
                    Room ID &amp; Password editing is locked 8 minutes after match start. Use <strong>Players &amp; Match Console</strong> to declare Win/Loss, Kills &amp; Token Awards.
                  </div>
                );
              }

              return (
                <div className="space-y-3 rounded-xl border border-violet-500/35 bg-slate-900/75 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
                      <KeyRound className="h-4 w-4" /> Room ID &amp; Password (Optional)
                    </p>
                    <div className="flex items-center gap-1.5">
                      {(['before_match', 'now'] as const).map((rm) => (
                        <button
                          key={rm}
                          type="button"
                          onClick={() => setRoomReleaseMode(rm)}
                          className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-bold transition ${
                            roomReleaseMode === rm
                              ? 'border-violet-400 bg-violet-500/25 text-white'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          {rm === 'before_match' ? 'Schedule' : 'Send Now'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Room ID</Label>
                      <Input
                        value={customRoomId}
                        onChange={(e) => setCustomRoomId(e.target.value)}
                        placeholder="e.g. 11357410"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Password</Label>
                      <Input
                        value={customRoomPassword}
                        onChange={(e) => setCustomRoomPassword(e.target.value)}
                        placeholder="e.g. FF9900"
                      />
                    </div>
                    {roomReleaseMode === 'before_match' && (
                      <div className="space-y-1">
                        <Label className="text-xs">Send Before Start</Label>
                        <select
                          value={String(roomReleaseMinutesBefore)}
                          onChange={(e) => setRoomReleaseMinutesBefore(Number(e.target.value))}
                          className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white"
                        >
                          <option value="5">5 min before</option>
                          <option value="10">10 min before</option>
                          <option value="15">15 min before</option>
                          <option value="20">20 min before</option>
                          <option value="30">30 min before</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Highlights List Builder (+ Add Highlight) */}
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:col-span-2">
              <Label className="text-xs font-bold uppercase tracking-wide text-amber-300">Match Highlights</Label>
              <div className="flex gap-2">
                <Input
                  value={highlightInput}
                  onChange={(e) => setHighlightInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const next = highlightInput.trim();
                      if (!next) return;
                      const items = highlightsEn ? highlightsEn.split('\n').filter(Boolean) : [];
                      setHighlightsEn([...items, next].join('\n'));
                      setHighlightInput('');
                    }
                  }}
                  placeholder="Add highlight point (e.g. Headshot Special • 200% Cash Pool)..."
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const next = highlightInput.trim();
                    if (!next) return;
                    const items = highlightsEn ? highlightsEn.split('\n').filter(Boolean) : [];
                    setHighlightsEn([...items, next].join('\n'));
                    setHighlightInput('');
                  }}
                >
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </div>
              {highlightsEn && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {highlightsEn
                    .split('\n')
                    .filter(Boolean)
                    .map((item, idx) => (
                      <span
                        key={`${item}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-100"
                      >
                        <span>{item}</span>
                        <button
                          type="button"
                          onClick={() => {
                            const nextList = highlightsEn
                              .split('\n')
                              .filter(Boolean)
                              .filter((_, i) => i !== idx);
                            setHighlightsEn(nextList.join('\n'));
                          }}
                          className="cursor-pointer text-amber-300 hover:text-white"
                          aria-label="Remove highlight"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Expandable Description & Rules Builders */}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button
                type="button"
                size="sm"
                variant={showDescriptionBox ? 'default' : 'outline'}
                onClick={() => setShowDescriptionBox((v) => !v)}
              >
                <FileText className="h-3.5 w-3.5" />
                {showDescriptionBox ? 'Hide Description' : '+ Add Description'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={showRulesBox ? 'default' : 'outline'}
                onClick={() => setShowRulesBox((v) => !v)}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {showRulesBox ? 'Hide Rules' : '+ Add Rules'}
              </Button>
            </div>

            {showDescriptionBox && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Match Description</Label>
                <Textarea
                  value={descriptionEn}
                  onChange={(e) => setDescriptionEn(e.target.value)}
                  placeholder="Optional short overview of lobby format and room entry..."
                />
              </div>
            )}

            {showRulesBox && (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:col-span-2">
                <Label className="text-xs font-bold uppercase tracking-wide text-cyan-300">
                  Match Rules (+ Add Rule)
                </Label>
                <div className="flex gap-2">
                  <Input
                    value={ruleInput}
                    onChange={(e) => setRuleInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const next = ruleInput.trim();
                        if (!next) return;
                        const existing = rulesEn ? rulesEn.split('\n').filter(Boolean) : [];
                        setRulesEn([...existing, `${existing.length + 1}. ${next}`].join('\n'));
                        setRuleInput('');
                      }
                    }}
                    placeholder="Type a rule (e.g. No Emulator or Hackers Allowed)..."
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const next = ruleInput.trim();
                      if (!next) return;
                      const existing = rulesEn ? rulesEn.split('\n').filter(Boolean) : [];
                      setRulesEn([...existing, `${existing.length + 1}. ${next}`].join('\n'));
                      setRuleInput('');
                    }}
                  >
                    <Plus className="h-4 w-4" /> Add Rule
                  </Button>
                </div>
                {rulesEn && (
                  <div className="space-y-1 pt-1">
                    {rulesEn
                      .split('\n')
                      .filter(Boolean)
                      .map((line, idx) => (
                        <div
                          key={`${line}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                        >
                          <span>{line}</span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextList = rulesEn
                                .split('\n')
                                .filter(Boolean)
                                .filter((_, i) => i !== idx);
                              setRulesEn(nextList.join('\n'));
                            }}
                            className="cursor-pointer text-rose-400 hover:text-rose-200"
                            aria-label="Remove rule"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5 sm:col-span-2">
              <div className="flex items-center justify-between">
                <Label>Reward Summary</Label>
                <button
                  type="button"
                  onClick={() => syncRecommendedValues({ force: true })}
                  className="cursor-pointer text-[11px] font-semibold text-cyan-300 hover:underline"
                >
                  Auto Fill
                </button>
              </div>
              <Input
                value={rewardEn}
                onChange={(e) => setRewardEn(e.target.value)}
                placeholder="e.g. 96 A Prize Pool (Winner Takes All)"
              />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800/80 pt-4 sm:col-span-2">
              {editingId && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditingId(undefined);
                    setActiveSection('list');
                  }}
                >
                  Cancel Edit
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void saveTournamentPayload('draft')}
              >
                <Save className="h-4 w-4 text-amber-300" /> Save as Draft
              </Button>
              <Button type="submit" disabled={busy}>
                {editingId ? 'Confirm & Save Tournament' : 'Confirm & Create Tournament'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      </div>
      )}

      {!inspectTargetId && !winnerTarget && activeSection === 'list' && (
      <Card id="created-tournaments-panel" className="w-full">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-4">
          <CardTitle className="text-lg sm:text-xl">Created Tournaments ({tournaments.length})</CardTitle>
          <span className="text-xs text-slate-400">Click any tournament to enter &amp; manage confirmed players</span>
        </CardHeader>
        <CardContent className="space-y-3.5 pt-4">
          {pauseTarget && (
            <div className="space-y-3 rounded-xl border border-amber-400/50 bg-amber-500/10 p-4">
              <p className="text-sm font-bold text-amber-200">
                Pause Tournament: {pauseTarget.title_en}
              </p>
              <Input
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                placeholder="Enter reason (e.g. Custom room maintenance / delayed by 15 min)..."
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => togglePauseTournament(pauseTarget, true)}
                >
                  Confirm Pause with Reason
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setPauseTarget(null);
                    setPauseReason('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {tournaments.map((t) => {
            const pState = pauseStatesMap[`tournament:${t.id}`];
            const isPaused = Boolean(pState?.isPaused);
            const effectiveStatus =
              nowMs > 0
                ? resolveEffectiveTournamentStatus(
                    {
                      status: t.status,
                      registration_end: t.registration_end,
                      start_at: t.start_at,
                    },
                    nowMs
                  )
                : t.status;
            const isFinished = t.status === 'completed' || t.status === 'cancelled';
            const isPostStartLocked =
              nowMs > 0 &&
              isTournamentPostStartLocked({ status: t.status, start_at: t.start_at }, nowMs);
            const isStartedOrLive =
              !isFinished &&
              (effectiveStatus === 'live' || (nowMs > 0 && Date.parse(t.start_at) <= nowMs));
            const tStats = confirmedStatsByTournament[t.id] ?? { joinedCount: 0, totalCollected: 0 };
            return (
            <div
              key={t.id}
              className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/65 p-4 transition hover:border-amber-500/40"
            >
              {/* Band 1: Title + Confirmed Stats + Status Pills */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setInspectTargetId(t.id)}
                  className="min-w-0 flex-1 text-left cursor-pointer group"
                >
                  <p className="font-semibold text-white group-hover:text-amber-300 transition-colors">
                    {t.title_en}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {t.game_mode.toUpperCase()} &bull; {t.mode.toUpperCase()} &bull; {t.map} &bull;{' '}
                    <strong className="text-cyan-200">{tStats.joinedCount} / {t.maximum_slots}</strong> confirmed slots &bull; Entry:{' '}
                    {t.entry_fee ? `${t.entry_fee} Tokens` : 'FREE'} &bull; Prize: {t.winning_prize_tokens ?? 0} Tokens
                    {tStats.totalCollected > 0 ? (
                      <> &bull; Collected: <strong className="text-emerald-300">{tStats.totalCollected} Tokens</strong></>
                    ) : null}
                  </p>
                  <p className="mt-1 text-[11px] font-medium text-cyan-300/80 group-hover:text-cyan-200">
                    {isPostStartLocked
                      ? 'Match Live (8m+ Elapsed) — Enter to manage confirmed players, Win/Loss & Awards'
                      : 'Click to enter Tournament & view token-confirmed players'}
                  </p>
                  {isPaused && pState?.reason && (
                    <p className="mt-1 text-xs font-semibold text-amber-300">
                      Paused Reason: {pState.reason}
                    </p>
                  )}
                </button>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {roomCredentialsByTournament[t.id] && !isPostStartLocked && (
                    <Badge variant="purple">
                      Room ID: {roomCredentialsByTournament[t.id].room_id}
                    </Badge>
                  )}
                  {isPostStartLocked && <Badge variant="warning">LIVE &bull; 8M+ LOCKED</Badge>}
                  {isPaused && <Badge variant="warning">PAUSED</Badge>}
                  <Badge>{t.status}</Badge>
                </div>
              </div>

              {/* Band 2: Cleanly Split Primary Actions vs Lifecycle Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setInspectTargetId(t.id)}
                    className="h-8 border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                  >
                    <Users className="h-3.5 w-3.5 text-cyan-300" /> Players &amp; Match Console
                  </Button>
                  {isStartedOrLive ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setWinnerTarget(t)}
                      className="h-8 border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Trophy className="h-3.5 w-3.5 text-amber-300" /> Declare Win &amp; Release Tokens
                    </Button>
                  ) : (
                    !isFinished && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            setConfirmState({
                              title: `Start "${t.title_en}" Right Now?`,
                              description:
                                'Timer will drop to 00h 00m immediately, registrations will close, and match status becomes LIVE.',
                              confirmLabel: 'Confirm & Start Now',
                              variant: 'primary',
                              onConfirm: async () => {
                                await startTournamentNow(t);
                              },
                            })
                          }
                          className="h-8 border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                        >
                          <Play className="h-3.5 w-3.5 text-emerald-300" /> Start Now
                        </Button>
                        <Button size="sm" variant="outline" className="h-8" onClick={() => loadForEdit(t, false)}>
                          <Pencil className="h-3.5 w-3.5 text-cyan-300" /> Edit / Room ID
                        </Button>
                      </>
                    )
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {!isPostStartLocked && !isFinished && t.status !== 'registration_open' && !isPaused && (
                    <Button size="sm" variant="secondary" className="h-8" disabled={busy} onClick={() => quickStatus(t, 'registration_open')}>
                      Open Reg
                    </Button>
                  )}
                  {!isPostStartLocked && !isFinished && t.status === 'registration_open' && !isPaused && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8"
                      disabled={busy}
                      onClick={() =>
                        setConfirmState({
                          title: `Close Registration for "${t.title_en}"?`,
                          description: 'New players will no longer be able to join until you reopen registration.',
                          confirmLabel: 'Confirm Close Reg',
                          variant: 'warning',
                          onConfirm: async () => {
                            await quickStatus(t, 'registration_closed');
                          },
                        })
                      }
                    >
                      Close Reg
                    </Button>
                  )}
                  {!isPostStartLocked && !isFinished && (
                    isPaused ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        disabled={busy}
                        onClick={() => togglePauseTournament(t, false)}
                      >
                        <PlayCircle className="h-3.5 w-3.5 text-emerald-300" /> Resume
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => {
                          setPauseTarget(t);
                          setPauseReason('');
                        }}
                      >
                        <PauseCircle className="h-3.5 w-3.5 text-amber-300" /> Pause (Reason)
                      </Button>
                    )
                  )}
                  {!isPostStartLocked && (
                    <Button size="sm" variant="ghost" className="h-8 px-2.5" onClick={() => loadForEdit(t, true)} title="Duplicate">
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8"
                    disabled={busy}
                    onClick={() => {
                      const refundEligible = isTournamentDeleteRefundEligible(
                        { status: effectiveStatus, start_at: t.start_at },
                        false,
                        nowMs || Date.now()
                      );
                      setConfirmState({
                        title: !refundEligible
                          ? t.status === 'completed'
                            ? `Delete Completed Tournament "${t.title_en}"?`
                            : `Delete Started Tournament "${t.title_en}" (No Refund)?`
                          : `Delete Unplayed "${t.title_en}" & Refund Players?`,
                        description: !refundEligible
                          ? 'This match has ALREADY STARTED, is completed, or has rewards/cancelled state. Deleting removes the tournament only — ZERO tokens will be refunded to players and existing rewards remain untouched.'
                          : 'This tournament has NOT started yet (before start time) and has NO rewards released. Deleting now will REFUND all verified A / AR entry tokens back to every joined player wallet.',
                        confirmLabel: !refundEligible
                          ? 'Confirm Delete (No Refund)'
                          : 'Confirm Delete & Refund',
                        variant: 'danger',
                        onConfirm: async () => {
                          await deleteTournament(t.id);
                        },
                      });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </Button>
                </div>
              </div>
            </div>
            );
          })}
        </CardContent>
      </Card>
      )}

      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          await confirmState.onConfirm();
          setConfirmState(null);
        }}
      />
    </div>
  );
}

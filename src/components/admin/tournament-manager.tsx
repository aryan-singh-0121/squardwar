'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { toast } from 'sonner';
import { Plus, Copy, Trash2, Upload, Coins, Zap, KeyRound, Pencil, Trophy, PauseCircle, PlayCircle, ListChecks, Save, Users, Swords } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import { resolveEffectiveTournamentStatus, slugify } from '@/lib/utilities/cn';
import { ARENAX_POSTER_PRESETS } from '@/lib/utilities/posters';
import type { PauseStateEntry } from '@/features/tournaments/pause-state';
import { QuickDateTimePicker, formatLocalInput, buildClockPreset } from '@/components/admin/quick-datetime-picker';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';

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
    label: '1 vs 1 Custom (2 Players • 50 Tokens)',
    titleEn: '1v1 Custom Iron Cage',
    titleHi: '1v1 कस्टम आयरन केज',
    mode: 'solo',
    gameMode: 'custom',
    map: 'Lone Wolf',
    slots: 2,
    entryFee: 50,
    prizeTokens: 96,
    isTvT: false,
    banner: '/images/posters/lone-wolf-1v1.svg',
    highlightsEn: '1 vs 1 Custom Room (2 Players Total) • Tap Seat #1 or #2',
    rewardEn: '96 A Tokens Winner Takes All (4% Owner Margin)',
  },
  {
    label: '2 vs 2 Custom (4 Players • 50 Tokens)',
    titleEn: '2v2 Custom Clash Room',
    titleHi: '2v2 कस्टम क्लैश रूम',
    mode: 'duo',
    gameMode: 'custom',
    map: 'Bermuda Clash',
    slots: 4,
    entryFee: 50,
    prizeTokens: 192,
    isTvT: false,
    banner: '/images/posters/clash-squad.svg',
    highlightsEn: '2 vs 2 Custom Squad (4 Players Total: 2 Team A vs 2 Team B)',
    rewardEn: '192 A Tokens Split Winning Side (4% Owner Margin)',
  },
  {
    label: '4 vs 4 Clash Squad (8 Players • 100 Tokens)',
    titleEn: '4v4 Clash Squad Redzone',
    titleHi: '4v4 क्लैश स्क्वाड रेडज़ोन',
    mode: 'squad',
    gameMode: 'cs_rank',
    map: 'Bermuda Clash',
    slots: 8,
    entryFee: 100,
    prizeTokens: 768,
    isTvT: false,
    banner: '/images/posters/clash-squad.svg',
    highlightsEn: '4 vs 4 Clash Squad (8 Players: 4 Team A vs 4 Team B)',
    rewardEn: '768 A Tokens Split Winning Team (4% Owner Margin)',
  },
  {
    label: 'Solo BR 48P (1 Player Join • 20 Tokens • 15/Kill)',
    titleEn: '48P Solo BR Ranked Bermuda Cup',
    titleHi: '48P सोलो BR रैंक्ड बरमूडा कप',
    mode: 'solo',
    gameMode: 'br_rank',
    map: 'Bermuda',
    slots: 48,
    entryFee: 20,
    prizeTokens: 922,
    perKillTokens: 15,
    isTvT: false,
    banner: '/images/posters/bermuda-royale.svg',
    highlightsEn: '48 Players Solo BR Ranked • 15 A Per Kill + Survivor Booyah Pool',
    rewardEn: '15 A Per Kill + Top Survivor Pool (922 A Total)',
  },
  {
    label: 'Duo BR 48P (2 Players Join • 40 Tokens • 1-Pay)',
    titleEn: '48P Duo BR Ranked Kalahari Cup',
    titleHi: '48P डुओ BR रैंक्ड कालाहारी कप',
    mode: 'duo',
    gameMode: 'br_rank',
    map: 'Kalahari',
    slots: 24,
    entryFee: 40,
    prizeTokens: 922,
    perKillTokens: 15,
    isTvT: false,
    banner: '/images/posters/kalahari-blitz.svg',
    highlightsEn: '48 Players (24 Duo Teams • 1 Payer Pays per Duo) • 15 A Per Kill + Booyah Pool',
    rewardEn: '15 A Per Kill + Top Duo Pool (922 A Total)',
  },
  {
    label: 'Squad BR 48P (4 Players Join • 80 Tokens • 1-Pay)',
    titleEn: '48P Squad BR Ranked Purgatory Cup',
    titleHi: '48P स्क्वाड BR रैंक्ड पर्गेटरी कप',
    mode: 'squad',
    gameMode: 'br_rank',
    map: 'Purgatory',
    slots: 12,
    entryFee: 80,
    prizeTokens: 922,
    perKillTokens: 15,
    isTvT: false,
    banner: '/images/posters/bermuda-royale.svg',
    highlightsEn: '48 Players (12 Squad Teams • 1 Captain Pays per Squad) • 15 A Per Kill + Booyah Pool',
    rewardEn: '15 A Per Kill + Top Squad Pool (922 A Total)',
  },
];

function buildPresetSchedule() {
  const now = Date.now();
  return {
    suffix: String(now).slice(-4),
    regStartIso: formatLocalInput(now),
    regEndIso: formatLocalInput(now + 2 * 3_600_000),
    matchStartIso: formatLocalInput(now + 2.25 * 3_600_000),
  };
}

export function AdminTournamentManager({
  tournaments,
  roomCredentialsByTournament = {},
  pauseStatesMap = {},
}: {
  tournaments: Tournament[];
  roomCredentialsByTournament?: Record<string, { matchId: string; room_id: string; room_password: string }>;
  pauseStatesMap?: Record<string, PauseStateEntry>;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'list' | 'create'>(tournaments.length > 0 ? 'list' : 'create');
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
  const [registrationStart, setRegistrationStart] = useState(() => new Date().toISOString().slice(0, 16));
  const [startAt, setStartAt] = useState(() =>
    new Date(Date.now() + 86400_000 * 4).toISOString().slice(0, 16)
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
    setRegistrationStart(t.registration_start.slice(0, 16));
    setStartAt(t.start_at.slice(0, 16));
    setRulesEn(t.rules_en);
    setRewardEn(t.reward_description_en);
    setBannerUrl(t.banner_url ?? '');
    setIsFeatured(t.is_featured);
    const savedCreds = duplicate ? undefined : roomCredentialsByTournament[t.id];
    setCustomRoomId(savedCreds?.room_id ?? '');
    setCustomRoomPassword(savedCreds?.room_password ?? '');
    setActiveTab('create');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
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
      const res = await fetch('/api/v1/tournaments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId,
          slug: slug || slugify(titleEn),
          title_en: titleEn,
          title_hi: titleEn,
          description_en: descriptionEn,
          description_hi: descriptionEn,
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
          rules_en: rulesEn,
          rules_hi: rulesEn,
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
      if (data.wasCompleted) {
        toast.success('Completed tournament deleted cleanly (winner & player tokens unchanged).');
      } else if (Number(data.refundedCount ?? 0) > 0) {
        toast.success(
          `Tournament deleted! Refunded ${data.refundedATokens ?? 0} A & ${data.refundedARTokens ?? 0} AR tokens to ${data.refundedCount} entries.`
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
      {/* Easy Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 p-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'list'
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span>Created Tournaments ({tournaments.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition cursor-pointer ${
              activeTab === 'create'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>{editingId ? 'Editing Tournament' : '+ Create New Tournament'}</span>
          </button>
        </div>
        <p className="text-xs text-slate-400">
          Declare Winners • Release Tokens • Pause with Reason • Edit Custom Room ID/Pass
        </p>
      </div>

      {activeTab === 'create' && !inspectTargetId && !winnerTarget && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Plus className="h-5 w-5 text-cyan-400" />
            <span>{editingId ? 'Edit Tournament' : 'Create Tournament'}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!editingId && (
            <div className="mb-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5">
              <p className="mb-2 flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
                <Zap className="h-3.5 w-3.5" />
                1-Click Paid Match Templates (Auto-fills Rules, Slots &amp; Match #1)
              </p>
              <div className="flex flex-wrap gap-2">
                {PAID_MATCH_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyPaidTemplate(tpl)}
                    className="cursor-pointer rounded-lg border border-amber-400/40 bg-slate-950/85 px-3 py-1.5 text-xs font-semibold text-amber-100 transition hover:border-amber-400 hover:bg-amber-500/20"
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
            <div className="space-y-1.5">
              <Label>Game Mode</Label>
              <select
                value={gameMode}
                onChange={(e) => {
                  const nextGm = e.target.value as GameMode;
                  const isNextBr = nextGm === 'br_rank' || nextGm === 'battle_royale';
                  const nextTvt = isNextBr ? false : isTeamVsTeam;
                  const nextSize = mode === 'solo' ? 1 : mode === 'duo' ? 2 : mode === 'squad' ? 4 : customTeamSize;
                  setGameMode(nextGm);
                  if (isNextBr && isTeamVsTeam) setIsTeamVsTeam(false);
                  const nextSlots = getRecommendedRoomSlots(mode, nextGm, nextTvt);
                  setMaximumSlots(nextSlots);
                  syncRecommendedValues({ gm: nextGm, tvt: nextTvt, teamSize: nextSize, slots: nextSlots });
                }}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="custom">Custom (1v1 = 2P / 2v2 = 4P / 4v4 = 8P)</option>
                <option value="cs_rank">CS Rank (4v4 = 8P)</option>
                <option value="clash_squad">Clash Squad (2v2 = 4P / 4v4 = 8P)</option>
                <option value="br_rank">BR Rank (48 Players • 1/2/4 Team Join)</option>
                <option value="battle_royale">Battle Royale (48 Players • 1/2/4 Team Join)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Player Section</Label>
              <select
                value={mode}
                onChange={(e) => {
                  const nextMode = e.target.value as TournamentMode;
                  const nextTeamSize = nextMode === 'solo' ? 1 : nextMode === 'duo' ? 2 : 4;
                  setMode(nextMode);
                  setCustomTeamSize(nextTeamSize);
                  const nextSlots = getRecommendedRoomSlots(nextMode, gameMode, isTeamVsTeam);
                  setMaximumSlots(nextSlots);
                  syncRecommendedValues({ m: nextMode, teamSize: nextTeamSize, slots: nextSlots });
                }}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="solo">Solo (1v1 = 2P / BR 48P = 48 Slots)</option>
                <option value="duo">Duo (2v2 = 4P / BR 48P = 24 Teams)</option>
                <option value="squad">Squad (4v4 = 8P / BR 48P = 12 Teams)</option>
                <option value="custom">Custom Size</option>
              </select>
            </div>
            {(gameMode === 'br_rank' || gameMode === 'battle_royale') && (
              <div className="space-y-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 p-3 sm:col-span-2">
                <Label className="text-xs font-bold uppercase tracking-wide text-cyan-200">
                  48-Player Team Join Option (1 Player Pays Entry for Whole Team)
                </Label>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    { m: 'solo' as const, size: 1, slots: 48, title: '1 Player (Solo)', sub: '48 Individual Slots' },
                    { m: 'duo' as const, size: 2, slots: 24, title: '2 Players (Duo)', sub: '24 Team Slots • 1 Pays' },
                    { m: 'squad' as const, size: 4, slots: 12, title: '4 Players (Squad)', sub: '12 Team Slots • 1 Pays' },
                  ].map((opt) => {
                    const active = customTeamSize === opt.size && maximumSlots === opt.slots && mode === opt.m;
                    return (
                      <button
                        key={opt.size}
                        type="button"
                        onClick={() => {
                          setMode(opt.m);
                          setCustomTeamSize(opt.size);
                          setIsTeamVsTeam(false);
                          setMaximumSlots(opt.slots);
                          syncRecommendedValues({
                            m: opt.m,
                            teamSize: opt.size,
                            slots: opt.slots,
                            tvt: false,
                            force: true,
                          });
                        }}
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
            {mode === 'custom' && (
              <div className="space-y-1.5">
                <Label>Custom Team Size (Players per Team)</Label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={customTeamSize}
                  onChange={(e) => setCustomTeamSize(Number(e.target.value))}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Map</Label>
              <Input value={map} onChange={(e) => setMap(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>
                Max Seats ({prizeAdvice.totalPlayers} Players • {customTeamSize}P/Slot{isTeamVsTeam ? ' • 2 Team Slots' : ''})
              </Label>
              <Input
                type="number"
                min={2}
                max={48}
                readOnly={
                  isTeamVsTeam ||
                  (mode !== 'custom' && (gameMode === 'custom' || gameMode === 'cs_rank' || gameMode === 'clash_squad'))
                }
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

            {gameMode !== 'br_rank' && gameMode !== 'battle_royale' && (
              <div className="flex items-center sm:col-span-2">
                <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-100">
                  <input
                    type="checkbox"
                    checked={isTeamVsTeam}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsTeamVsTeam(checked);
                      const nextMode = checked && mode === 'solo' ? 'squad' : mode;
                      const nextTeamSize = nextMode === 'solo' ? 1 : nextMode === 'duo' ? 2 : 4;
                      if (nextMode !== mode) {
                        setMode(nextMode);
                        setCustomTeamSize(nextTeamSize);
                      }
                      const nextSlots = checked ? 2 : getRecommendedRoomSlots(nextMode, gameMode, false);
                      setMaximumSlots(nextSlots);
                      syncRecommendedValues({ tvt: checked, m: nextMode, teamSize: nextTeamSize, slots: nextSlots });
                    }}
                  />
                  <span>
                    Team vs Team Mode (2 Full Slots: Team A vs Team B • 1 Captain books whole team &amp; pays all tickets in 1 pay)
                  </span>
                </label>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Entry Fee (Tokens per Seat / 0 = Free)</Label>
              <Input
                type="number"
                min={0}
                value={entryFee}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setEntryFee(val);
                  syncRecommendedValues({ fee: val });
                }}
              />
            </div>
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

            <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 sm:col-span-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Smart Entry vs Owner Profit &amp; Reward Recommender (0%–30%)
                  </p>
                  <p className="text-[11px] text-slate-300">
                    {prizeAdvice.totalPlayers} total players • {prizeAdvice.payingSlots} paying slots &times; {entryFee} ={' '}
                    <strong className="text-white">{prizeAdvice.totalCollected} Tokens</strong> &rarr; Current Owner Profit:{' '}
                    <strong className={liveOwnerProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {liveOwnerProfit >= 0 ? `+${liveOwnerProfit}` : liveOwnerProfit} Tokens ({liveOwnerMarginPct}%)
                    </strong>{' '}
                    &bull; Prize Pool: <strong className="text-amber-300">{winningPrizeTokens} A</strong>
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAutoRecommendPrize(true);
                    syncRecommendedValues({ force: true });
                  }}
                >
                  Apply Recommended ({prizeAdvice.recommendedPrizePool} A)
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([0, 3, 4, 5, 8, 10, 12, 15, 20] as const).map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      setOwnerMarginPct(pct);
                      setAutoRecommendPrize(true);
                      syncRecommendedValues({ margin: pct, force: true });
                    }}
                    className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-xs font-bold transition ${
                      ownerMarginPct === pct
                        ? 'border-emerald-300 bg-emerald-400 text-slate-950 shadow-sm'
                        : 'border-white/15 bg-slate-950 text-slate-300 hover:border-emerald-400/50 hover:text-white'
                    }`}
                  >
                    {pct === 0 ? '0% (No Fee)' : `${pct}% Profit`}
                  </button>
                ))}

                <div className="ml-auto flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/90 px-2.5 py-1">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Custom %
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.5}
                    aria-label="Custom owner profit percentage"
                    value={ownerMarginPct}
                    onChange={(e) => {
                      const nextPct = Math.min(30, Math.max(0, Number(e.target.value) || 0));
                      setOwnerMarginPct(nextPct);
                      setAutoRecommendPrize(true);
                      syncRecommendedValues({ margin: nextPct, force: true });
                    }}
                    className="w-14 bg-transparent text-right font-mono text-xs font-bold text-emerald-300 focus:outline-none"
                  />
                  <span className="font-mono text-xs text-slate-400">%</span>
                </div>
              </div>

              <div className="grid gap-2 text-[11px] sm:grid-cols-3">
                <div className="rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-slate-300">
                  <span className="text-slate-400">Gross Collection:</span>{' '}
                  <strong className="font-mono text-white">{prizeAdvice.totalCollected} A</strong>
                </div>
                <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-emerald-200">
                  <span className="text-emerald-300/80">Your Net Profit:</span>{' '}
                  <strong className="font-mono text-emerald-300">
                    {liveOwnerProfit >= 0 ? `+${liveOwnerProfit}` : liveOwnerProfit} A ({liveOwnerMarginPct}%)
                  </strong>
                </div>
                <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-amber-200">
                  <span className="text-amber-300/80">Player Reward Pool:</span>{' '}
                  <strong className="font-mono text-amber-300">{winningPrizeTokens} A Tokens</strong>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={autoRecommendPrize}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoRecommendPrize(checked);
                    if (checked) syncRecommendedValues({ force: true });
                  }}
                />
                <span>Auto-update Winning Prize when Entry Fee, Slots, or Profit % changes (manual override shows real-time profit)</span>
              </label>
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
                label="Tournament Start Time (Auto-closes when seats fill or start time arrives)"
                value={startAt}
                onChange={setStartAt}
                accent="violet"
                presets={[
                  { label: '+30m', getValue: () => formatLocalInput(Date.now() + 30 * 60_000) },
                  { label: '+1h', getValue: () => formatLocalInput(Date.now() + 3_600_000) },
                  { label: 'Today 8 PM', getValue: () => buildClockPreset(0, 20, 0) },
                  { label: 'Today 9 PM', getValue: () => buildClockPreset(0, 21, 0) },
                  { label: 'Tomorrow 8 PM', getValue: () => buildClockPreset(1, 20, 0) },
                ]}
              />
              <p className="text-[11px] text-slate-400">
                Single fixed start schedule shown on countdown. Registration closes automatically once all seats fill or match starts.
              </p>
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label>Tournament Poster / Banner Preset or Custom Upload</Label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {ARENAX_POSTER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setBannerUrl(preset.url)}
                    className={`overflow-hidden rounded-lg border text-left transition cursor-pointer ${
                      bannerUrl === preset.url
                        ? 'border-cyan-400 ring-2 ring-cyan-400/40'
                        : 'border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <img src={preset.url} alt={preset.label} className="h-14 w-full object-cover" />
                    <p className="truncate px-2 py-1 text-[10px] font-medium text-slate-300">{preset.label}</p>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                />
                <span>Featured on Homepage</span>
              </label>
              {!editingId && (
                <label className="flex items-center gap-2 text-sm text-cyan-200">
                  <input
                    type="checkbox"
                    checked={autoCreateMatch}
                    onChange={(e) => setAutoCreateMatch(e.target.checked)}
                  />
                  <span>Auto-Create Match #1 + 20m Auto Room Release</span>
                </label>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                <Upload className="h-3.5 w-3.5" />
                <span>{bannerUrl ? 'Banner Selected (Upload Custom)' : 'Upload Custom Banner'}</span>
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

            {/* Custom Room ID & Password directly on Create / Edit */}
            <div className="space-y-3 rounded-xl border border-violet-500/35 bg-violet-950/20 p-4 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
                  <KeyRound className="h-4 w-4" /> Free Fire Custom Room ID &amp; Password (Optional — Change Anytime)
                </p>
                <Badge variant="purple">Auto-Saved to Match #1</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Custom Room ID</Label>
                  <Input
                    value={customRoomId}
                    onChange={(e) => setCustomRoomId(e.target.value)}
                    placeholder="e.g. 11357410"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Room Password</Label>
                  <Input
                    value={customRoomPassword}
                    onChange={(e) => setCustomRoomPassword(e.target.value)}
                    placeholder="e.g. FF9900"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Room Release Timing</Label>
                  <select
                    value={roomReleaseMode}
                    onChange={(e) => setRoomReleaseMode(e.target.value as 'now' | 'before_match')}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
                  >
                    <option value="before_match">Auto-Send Before Match Start</option>
                    <option value="now">Send Directly Now (Instant Access)</option>
                  </select>
                </div>
                {roomReleaseMode === 'before_match' && (
                  <div className="space-y-1.5">
                    <Label>Send Before Start Time</Label>
                    <select
                      value={String(roomReleaseMinutesBefore)}
                      onChange={(e) => setRoomReleaseMinutesBefore(Number(e.target.value))}
                      className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
                    >
                      <option value="5">5 minutes before start</option>
                      <option value="10">10 minutes before start</option>
                      <option value="15">15 minutes before start</option>
                      <option value="20">20 minutes before start</option>
                      <option value="30">30 minutes before start</option>
                      <option value="60">60 minutes before start</option>
                    </select>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Leave blank to enter later. Joined players automatically receive Room ID &amp; Password on the tournament page and notifications per your timing choice above.
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Match Highlights</Label>
              <Textarea value={highlightsEn} onChange={(e) => setHighlightsEn(e.target.value)} placeholder="Key match highlights, stream info, tie-breakers..." />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Description</Label>
              <Textarea value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Rules (Click-to-read by players)</Label>
              <Textarea value={rulesEn} onChange={(e) => setRulesEn(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Rewards Summary</Label>
              <Input value={rewardEn} onChange={(e) => setRewardEn(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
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
              {editingId && (
                <Button type="button" variant="ghost" onClick={() => setEditingId(undefined)}>
                  Cancel Edit
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      {(inspectTargetId || winnerTarget) && (
        <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setInspectTargetId(null);
              setWinnerTarget(null);
            }}
          >
            &larr; Back to All Tournaments
          </Button>
          <span className="text-xs text-slate-400">
            Focused Match Management View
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

      {activeTab === 'list' && !inspectTargetId && !winnerTarget && (
      <Card>
        <CardHeader>
          <CardTitle>All Created Tournaments ({tournaments.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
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
            const isStartedOrLive =
              !isFinished &&
              (effectiveStatus === 'live' || (nowMs > 0 && Date.parse(t.start_at) <= nowMs));
            return (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-amber-500/40"
            >
              <button
                type="button"
                onClick={() => setInspectTargetId(t.id)}
                className="min-w-[240px] flex-1 text-left cursor-pointer group"
              >
                <p className="font-semibold text-white group-hover:text-amber-300 transition-colors">
                  {t.title_en}
                </p>
                <p className="text-xs text-slate-400">
                  {t.game_mode.toUpperCase()} • {t.mode.toUpperCase()} • {t.map} • {t.maximum_slots} slots • Entry:{' '}
                  {t.entry_fee ? `${t.entry_fee} Tokens` : 'FREE'} • Prize: {t.winning_prize_tokens ?? 0} Tokens
                </p>
                <p className="mt-1 text-[11px] font-medium text-cyan-300/80 group-hover:text-cyan-200">
                  Click to view joined players &amp; FF UIDs, edit Room ID/Pass, auto-fill payouts, or refund
                </p>
                {isPaused && pState?.reason && (
                  <p className="mt-1 text-xs font-semibold text-amber-300">
                    Paused Reason: {pState.reason}
                  </p>
                )}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {roomCredentialsByTournament[t.id] && (
                  <Badge variant="purple">
                    Room ID: {roomCredentialsByTournament[t.id].room_id}
                  </Badge>
                )}
                {isPaused && <Badge variant="warning">PAUSED</Badge>}
                <Badge>{t.status}</Badge>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setInspectTargetId(t.id)}
                  className="border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                >
                  <Users className="h-3.5 w-3.5 text-cyan-300" /> Players &amp; Match Console
                </Button>
                {isStartedOrLive ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setWinnerTarget(t)}
                    className="border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Trophy className="h-3.5 w-3.5 text-amber-300" /> Declare Win &amp; Release Tokens
                  </Button>
                ) : (
                  !isFinished && (
                    <Button size="sm" variant="outline" onClick={() => loadForEdit(t, false)}>
                      <Pencil className="h-3.5 w-3.5 text-cyan-300" /> Edit / Room ID
                    </Button>
                  )
                )}
                {isPaused ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => togglePauseTournament(t, false)}
                  >
                    <PlayCircle className="h-3.5 w-3.5 text-emerald-300" /> Resume
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPauseTarget(t);
                      setPauseReason('');
                    }}
                  >
                    <PauseCircle className="h-3.5 w-3.5 text-amber-300" /> Pause (Reason)
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => loadForEdit(t, true)} title="Duplicate">
                  <Copy className="h-4 w-4" />
                </Button>
                {t.status !== 'registration_open' && !isPaused && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => quickStatus(t, 'registration_open')}>
                    Open Reg
                  </Button>
                )}
                {t.status === 'registration_open' && !isPaused && (
                  <Button
                    size="sm"
                    variant="secondary"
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
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() =>
                    setConfirmState({
                      title:
                        t.status === 'completed'
                          ? `Delete Completed Tournament "${t.title_en}"?`
                          : `Delete "${t.title_en}" & Refund Players?`,
                      description:
                        t.status === 'completed'
                          ? 'This tournament is ALREADY COMPLETED. Deleting removes only the tournament listing — zero tokens will be added or deducted from winners or players.'
                          : 'Results are NOT declared yet. Deleting now will automatically REFUND all verified A / AR entry tokens back to every joined player wallet before removing the tournament.',
                      confirmLabel:
                        t.status === 'completed'
                          ? 'Confirm Delete (Keep Tokens)'
                          : 'Confirm Delete & Refund',
                      variant: 'danger',
                      onConfirm: async () => {
                        await deleteTournament(t.id);
                      },
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </Button>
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

'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Plus, Copy, Trash2, Upload, QrCode, Coins, Zap, KeyRound, Pencil, Trophy, PauseCircle, PlayCircle, ListChecks, Save } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import { slugify } from '@/lib/utilities/cn';
import { ARENAX_POSTER_PRESETS } from '@/lib/utilities/posters';
import type { PauseStateEntry } from '@/features/tournaments/pause-state';
import { QuickDateTimePicker, formatLocalInput, buildClockPreset } from '@/components/admin/quick-datetime-picker';
import { DeclareWinnersPanel } from '@/components/admin/declare-winners-panel';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import {
  calculatePrizeRecommendation,
  getRecommendedRoomSlots,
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
  isTvT: boolean;
  banner: string;
  highlightsEn: string;
  rewardEn: string;
}> = [
  {
    label: '1v1 Lone Wolf (2 Players • 50 Tokens)',
    titleEn: 'Lone Wolf 1v1 Iron Cage',
    titleHi: 'लोन वुल्फ 1v1 आयरन केज',
    mode: 'solo',
    gameMode: 'custom',
    map: 'Lone Wolf',
    slots: 2,
    entryFee: 50,
    prizeTokens: 96,
    isTvT: false,
    banner: '/images/posters/lone-wolf-1v1.svg',
    highlightsEn: '1v1 Solo Duel (2 Players Total) • Fixed Seat #1 vs #2',
    rewardEn: '96 A Tokens Winner Takes All (4% Platform Fee)',
  },
  {
    label: 'CS 4v4 Room (8 Players • 100 Tokens)',
    titleEn: 'Clash Squad 4v4 Redzone',
    titleHi: 'क्लैश स्क्वाड 4v4 रेडज़ोन',
    mode: 'squad',
    gameMode: 'cs_rank',
    map: 'Bermuda Clash',
    slots: 8,
    entryFee: 100,
    prizeTokens: 768,
    isTvT: false,
    banner: '/images/posters/clash-squad.svg',
    highlightsEn: '4v4 Clash Squad (8 Players: 4 Ally vs 4 Enemy)',
    rewardEn: '768 A Tokens (Winning Side + MVP • 4% Platform Fee)',
  },
  {
    label: '4v4 Team vs Team (2 Squads / 8P • 100 Tokens)',
    titleEn: 'CS 4v4 Team vs Team Cup',
    titleHi: 'CS 4v4 टीम बनाम टीम कप',
    mode: 'squad',
    gameMode: 'cs_rank',
    map: 'Bermuda Clash',
    slots: 2,
    entryFee: 100,
    prizeTokens: 190,
    isTvT: true,
    banner: '/images/posters/clash-squad.svg',
    highlightsEn: '2 Full 4v4 Squad Slots (8 Players) • Captain 1-Pay Entry',
    rewardEn: '190 A Tokens Winner Takes All (5% Platform Fee)',
  },
  {
    label: 'Solo BR 48-Slot (20 Tokens)',
    titleEn: 'Bermuda Solo Survivor Room',
    titleHi: 'बरमूडा सोलो सर्वाइवर रूम',
    mode: 'solo',
    gameMode: 'br_rank',
    map: 'Bermuda',
    slots: 48,
    entryFee: 20,
    prizeTokens: 922,
    isTvT: false,
    banner: '/images/posters/bermuda-royale.svg',
    highlightsEn: '48 Live Seats • Fixed Seat Choice • Instant Token Entry',
    rewardEn: '922 A Tokens (#1: 461 • #2: 277 • #3: 184)',
  },
  {
    label: 'Duo BR 24-Slot (40 Tokens)',
    titleEn: 'Kalahari Duo Clash Room',
    titleHi: 'कालाहारी डुओ क्लैश रूम',
    mode: 'duo',
    gameMode: 'br_rank',
    map: 'Kalahari',
    slots: 24,
    entryFee: 40,
    prizeTokens: 922,
    isTvT: false,
    banner: '/images/posters/kalahari-blitz.svg',
    highlightsEn: '24 Duo Seats (48 Players) • Verified UIDs',
    rewardEn: '922 A Tokens Split Top 3 (4% Platform Fee)',
  },
  {
    label: 'Squad BR 12-Slot (50 Tokens)',
    titleEn: 'Squad Championship Lobby',
    titleHi: 'स्क्वाड चैंपियनशिप लॉबी',
    mode: 'squad',
    gameMode: 'br_rank',
    map: 'Bermuda',
    slots: 12,
    entryFee: 50,
    prizeTokens: 576,
    isTvT: false,
    banner: '/images/posters/booyah-grand-finals.svg',
    highlightsEn: '12 Full Squad Slots (48 Players) • Anti-Bot Verified',
    rewardEn: '576 A Tokens Winner Pool (4% Platform Fee)',
  },
];

function buildPresetSchedule() {
  const now = Date.now();
  return {
    suffix: String(now).slice(-4),
    regStartIso: new Date(now).toISOString().slice(0, 16),
    regEndIso: new Date(now + 2 * 3_600_000).toISOString().slice(0, 16),
    matchStartIso: new Date(now + 2.25 * 3_600_000).toISOString().slice(0, 16),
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
  const [titleHi, setTitleHi] = useState('');
  const [slug, setSlug] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [descriptionHi, setDescriptionHi] = useState('');
  const [mode, setMode] = useState<TournamentMode>('squad');
  const [customTeamSize, setCustomTeamSize] = useState(4);
  const [isTeamVsTeam, setIsTeamVsTeam] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>('br_rank');
  const [map, setMap] = useState('Bermuda');
  const [status, setStatus] = useState<Tournament['status']>('draft');
  const [maximumSlots, setMaximumSlots] = useState(8);
  const [entryFee, setEntryFee] = useState(50);
  const [winningPrizeTokens, setWinningPrizeTokens] = useState(384);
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
  });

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
    margin?: number;
    force?: boolean;
  }) => {
    const useAuto = next.force ?? autoRecommendPrize;
    if (!useAuto) return;
    const advice = calculatePrizeRecommendation({
      entryFee: next.fee ?? entryFee,
      maximumSlots: next.slots ?? maximumSlots,
      mode: next.m ?? mode,
      gameMode: next.gm ?? gameMode,
      isTeamVsTeam: next.tvt ?? isTeamVsTeam,
      customTeamSize,
      marginPercent: next.margin ?? ownerMarginPct,
    });
    setWinningPrizeTokens(advice.recommendedPrizePool);
    setRewardEn(advice.splitSummary);
  };
  const [paymentQrUrl, setPaymentQrUrl] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [highlightsEn, setHighlightsEn] = useState('');
  const [highlightsHi, setHighlightsHi] = useState('');
  const [registrationStart, setRegistrationStart] = useState(() => new Date().toISOString().slice(0, 16));
  const [registrationEnd, setRegistrationEnd] = useState(() =>
    new Date(Date.now() + 86400_000 * 3).toISOString().slice(0, 16)
  );
  const [startAt, setStartAt] = useState(() =>
    new Date(Date.now() + 86400_000 * 4).toISOString().slice(0, 16)
  );
  const [rulesEn, setRulesEn] = useState('');
  const [rulesHi, setRulesHi] = useState('');
  const [rewardEn, setRewardEn] = useState('');
  const [rewardHi, setRewardHi] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);
  const [autoCreateMatch, setAutoCreateMatch] = useState(true);
  const [customRoomId, setCustomRoomId] = useState('');
  const [customRoomPassword, setCustomRoomPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const applyPaidTemplate = (tpl: (typeof PAID_MATCH_TEMPLATES)[number]) => {
    const { suffix, regStartIso, regEndIso, matchStartIso } = buildPresetSchedule();

    setEditingId(undefined);
    setTitleEn(`${tpl.titleEn} #${suffix}`);
    setTitleHi(`${tpl.titleHi} #${suffix}`);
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
    setBannerUrl(tpl.banner);
    setHighlightsEn(tpl.highlightsEn);
    setHighlightsHi(tpl.highlightsEn);
    setDescriptionEn(`Pick your fixed room seat and join using A or AR Tokens. ${tpl.highlightsEn}.`);
    setDescriptionHi(`अपनी फिक्स्ड सीट चुनें और A या AR टोकन से जॉइन करें।`);
    setRulesEn('1. Verified Free Fire IGN & UID mandatory.\n2. Seat choice is fixed once locked.\n3. Room ID & Password unlock 20 minutes before start.');
    setRulesHi('1. सही Free Fire IGN व UID अनिवार्य।\n2. एक बार चुनी गई सीट लॉक रहती है।\n3. मैच से 20 मिनट पहले रूम आईडी मिलेगी।');
    setRewardEn(tpl.rewardEn);
    setRewardHi(tpl.rewardEn);
    setRegistrationStart(regStartIso);
    setRegistrationEnd(regEndIso);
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
    setTitleHi(duplicate ? `${t.title_hi} कॉपी` : t.title_hi);
    setSlug(duplicate ? `${t.slug}-copy-${tournaments.length + 1}` : t.slug);
    setDescriptionEn(t.description_en);
    setDescriptionHi(t.description_hi);
    setMode(t.mode);
    setCustomTeamSize(t.custom_team_size ?? 4);
    setIsTeamVsTeam(Boolean(t.is_team_vs_team));
    setGameMode(t.game_mode);
    setMap(t.map);
    setStatus(duplicate ? 'draft' : t.status);
    setMaximumSlots(t.maximum_slots);
    setEntryFee(t.entry_fee ?? 0);
    setWinningPrizeTokens(t.winning_prize_tokens ?? 0);
    setPaymentQrUrl(t.payment_qr_url ?? '');
    setIconUrl(t.icon_url ?? '');
    setHighlightsEn(t.highlights_en ?? '');
    setHighlightsHi(t.highlights_hi ?? '');
    setRegistrationStart(t.registration_start.slice(0, 16));
    setRegistrationEnd(t.registration_end.slice(0, 16));
    setStartAt(t.start_at.slice(0, 16));
    setRulesEn(t.rules_en);
    setRulesHi(t.rules_hi);
    setRewardEn(t.reward_description_en);
    setRewardHi(t.reward_description_hi);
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
      const res = await fetch('/api/v1/tournaments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingId,
          slug: slug || slugify(titleEn),
          title_en: titleEn,
          title_hi: titleHi,
          description_en: descriptionEn,
          description_hi: descriptionHi,
          mode,
          custom_team_size: customTeamSize,
          is_team_vs_team: isTeamVsTeam,
          game_mode: gameMode,
          entry_fee: entryFee,
          winning_prize_tokens: winningPrizeTokens,
          payment_qr_url: paymentQrUrl || null,
          icon_url: iconUrl || null,
          highlights_en: highlightsEn,
          highlights_hi: highlightsHi,
          map,
          status: overrideStatus ?? status,
          maximum_slots: maximumSlots,
          registration_start: new Date(registrationStart).toISOString(),
          registration_end: new Date(registrationEnd).toISOString(),
          start_at: new Date(startAt).toISOString(),
          rules_en: rulesEn,
          rules_hi: rulesHi,
          reward_description_en: rewardEn,
          reward_description_hi: rewardHi,
          banner_url: bannerUrl || null,
          is_featured: isFeatured,
          autoCreateMatch: !editingId && autoCreateMatch,
          room_id: customRoomId.trim() || undefined,
          room_password: customRoomPassword.trim() || undefined,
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

      {activeTab === 'create' && (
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
            <div className="space-y-1.5">
              <Label>Title (English)</Label>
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
              <Label>Title (Hindi)</Label>
              <Input value={titleHi} onChange={(e) => setTitleHi(e.target.value)} required />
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
                  setGameMode(nextGm);
                  if (!editingId) {
                    const nextSlots = getRecommendedRoomSlots(mode, nextGm, isTeamVsTeam);
                    setMaximumSlots(nextSlots);
                    syncRecommendedValues({ gm: nextGm, slots: nextSlots });
                  }
                }}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="custom">Custom (1v1 / Special)</option>
                <option value="cs_rank">CS Rank (4v4 • 8P)</option>
                <option value="br_rank">BR Rank (48P Map)</option>
                <option value="battle_royale">Battle Royale (48P)</option>
                <option value="clash_squad">Clash Squad (4v4 • 8P)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Player Section</Label>
              <select
                value={mode}
                onChange={(e) => {
                  const nextMode = e.target.value as TournamentMode;
                  setMode(nextMode);
                  setCustomTeamSize(nextMode === 'solo' ? 1 : nextMode === 'duo' ? 2 : 4);
                  if (!editingId) {
                    const nextSlots = getRecommendedRoomSlots(nextMode, gameMode, isTeamVsTeam);
                    setMaximumSlots(nextSlots);
                    syncRecommendedValues({ m: nextMode, slots: nextSlots });
                  }
                }}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="solo">Solo (1v1 = 2P / BR = 48P)</option>
                <option value="duo">Duo (2v2 = 4P / BR = 24 Teams)</option>
                <option value="squad">Squad (4v4 = 8P / BR = 12 Teams)</option>
                <option value="custom">Custom Size</option>
              </select>
            </div>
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
                Max Slots ({prizeAdvice.totalPlayers} Players Total{isTeamVsTeam ? ' • 2 Team Slots' : ''})
              </Label>
              <Input
                type="number"
                min={1}
                max={1000}
                value={maximumSlots}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMaximumSlots(val);
                  syncRecommendedValues({ slots: val });
                }}
                required
              />
            </div>

            <div className="flex items-center sm:col-span-2">
              <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-100">
                <input
                  type="checkbox"
                  checked={isTeamVsTeam}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsTeamVsTeam(checked);
                    const nextMode = checked && mode === 'solo' ? 'squad' : mode;
                    if (nextMode !== mode) setMode(nextMode);
                    const nextSlots = checked ? 2 : getRecommendedRoomSlots(nextMode, gameMode, false);
                    setMaximumSlots(nextSlots);
                    syncRecommendedValues({ tvt: checked, m: nextMode, slots: nextSlots });
                  }}
                />
                <span>
                  Team vs Team Mode (2 Full Slots: Team A vs Team B • 1 Captain books whole team &amp; pays all tickets in 1 pay)
                </span>
              </label>
            </div>

            <div className="space-y-1.5">
              <Label>Entry Fee (Tokens / 0 = Free)</Label>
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
                  <Coins className="h-3.5 w-3.5 text-amber-400" /> Winning Prize (Editable A Tokens)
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
              <Label>Match / Tournament Payment QR Code URL</Label>
              <div className="flex gap-2">
                <Input
                  value={paymentQrUrl}
                  onChange={(e) => setPaymentQrUrl(e.target.value)}
                  placeholder="https://... or upload QR"
                />
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 hover:border-cyan-400">
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Upload QR</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadToBucket(f, 'match-assets', 'qr/tr-qr', setPaymentQrUrl);
                    }}
                  />
                </label>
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

            <div className="sm:col-span-2 grid gap-4 lg:grid-cols-3">
              <QuickDateTimePicker
                label="Registration Start"
                value={registrationStart}
                onChange={setRegistrationStart}
                accent="cyan"
                presets={[
                  { label: 'Now', getValue: () => formatLocalInput(Date.now()) },
                  { label: '+1h', getValue: () => formatLocalInput(Date.now() + 3_600_000) },
                ]}
              />
              <QuickDateTimePicker
                label="Registration Closes"
                value={registrationEnd}
                onChange={setRegistrationEnd}
                accent="amber"
                presets={[
                  { label: '+2h', getValue: () => formatLocalInput(Date.now() + 2 * 3_600_000) },
                  { label: 'Today 8 PM', getValue: () => buildClockPreset(0, 20, 0) },
                  { label: '+1 Day', getValue: () => buildClockPreset(1, 20, 0) },
                ]}
              />
              <QuickDateTimePicker
                label="Tournament Start Time"
                value={startAt}
                onChange={setStartAt}
                accent="violet"
                presets={[
                  { label: '+2.5h', getValue: () => formatLocalInput(Date.now() + 2.5 * 3_600_000) },
                  { label: 'Today 9 PM', getValue: () => buildClockPreset(0, 21, 0) },
                  { label: 'Tomorrow 8 PM', getValue: () => buildClockPreset(1, 20, 0) },
                ]}
              />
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
              </div>
              <p className="text-[11px] text-slate-400">
                Leave blank if you want to enter later. If filled now (or while editing below), joined players receive Room ID &amp; Password automatically 20 mins before match start.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Highlights (EN)</Label>
              <Textarea value={highlightsEn} onChange={(e) => setHighlightsEn(e.target.value)} placeholder="Key match highlights, stream info, tie-breakers..." />
            </div>
            <div className="space-y-1.5">
              <Label>Highlights (HI)</Label>
              <Textarea value={highlightsHi} onChange={(e) => setHighlightsHi(e.target.value)} placeholder="मैच हाइलाइट्स..." />
            </div>
            <div className="space-y-1.5">
              <Label>Description (EN)</Label>
              <Textarea value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Description (HI)</Label>
              <Textarea value={descriptionHi} onChange={(e) => setDescriptionHi(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Rules (EN)</Label>
              <Textarea value={rulesEn} onChange={(e) => setRulesEn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Rules (HI)</Label>
              <Textarea value={rulesHi} onChange={(e) => setRulesHi(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Rewards Summary (EN)</Label>
              <Input value={rewardEn} onChange={(e) => setRewardEn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Rewards Summary (HI)</Label>
              <Input value={rewardHi} onChange={(e) => setRewardHi(e.target.value)} />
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

      {winnerTarget && (
        <DeclareWinnersPanel
          tournamentId={winnerTarget.id}
          matchId={roomCredentialsByTournament[winnerTarget.id]?.matchId ?? null}
          title={winnerTarget.title_en}
          prizePool={winnerTarget.winning_prize_tokens ?? 0}
          onClose={() => setWinnerTarget(null)}
          onCompleted={() => {
            setWinnerTarget(null);
            router.refresh();
          }}
        />
      )}

      {activeTab === 'list' && (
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
            return (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
            >
              <div>
                <p className="font-semibold text-white">{t.title_en}</p>
                <p className="text-xs text-slate-400">
                  {t.game_mode.toUpperCase()} • {t.mode.toUpperCase()} • {t.map} • {t.maximum_slots} slots • Entry:{' '}
                  {t.entry_fee ? `₹${t.entry_fee}` : 'FREE'} • Prize: {t.winning_prize_tokens ?? 0} Tokens
                </p>
                {isPaused && pState?.reason && (
                  <p className="mt-1 text-xs font-semibold text-amber-300">
                    Paused Reason: {pState.reason}
                  </p>
                )}
              </div>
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
                  variant="secondary"
                  onClick={() => setWinnerTarget(t)}
                  className="border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Trophy className="h-3.5 w-3.5 text-amber-300" /> Declare Win &amp; Release Tokens
                </Button>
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
                <Button size="sm" variant="outline" onClick={() => loadForEdit(t, false)}>
                  <Pencil className="h-3.5 w-3.5 text-cyan-300" /> Edit / Room ID
                </Button>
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

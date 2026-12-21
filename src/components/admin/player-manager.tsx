'use client';

/**
 * File: src/components/admin/player-manager.tsx
 * Kya Kam Hai (Job): Admin Console component (player-manager) managing tournament/match/player/finance operations.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Player freeze, account pause & withdrawal pause toggles.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: AdminPlayerManager.
 * Endpoints: /api/v1/admin/players.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Search,
  Ban,
  CheckCircle,
  PauseCircle,
  Snowflake,
  Wallet,
  BellRing,
  Trash2,
  MessageSquarePlus,
  UserCheck,
  Copy,
  Eye,
  ArrowLeft,
  RotateCcw,
  Coins,
  Trophy,
  MessageSquare,
  Flag,
} from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import type { FullUserInspectPayload } from '@/features/admin/player-inspect';
import type { AccountStatus, AdminRole, Profile } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';

interface PlayerDirectoryEntry extends Profile {
  user_roles: Array<{ role: AdminRole }>;
  user_code: string;
  email?: string | null;
  phone?: string | null;
  is_paused?: boolean;
  withdraw_paused?: boolean;
  is_frozen?: boolean;
  freeze_reason?: string | null;
  admin_notes_count?: number;
  balance?: number;
  ar_balance?: number;
  dispute_count?: number;
}

type FilterTab = 'all' | 'active' | 'suspended' | 'paused' | 'withdraw_paused' | 'frozen';

export function AdminPlayerManager({
  players = [],
  isSuperAdmin,
  initialInspectedUser = null,
}: {
  players?: PlayerDirectoryEntry[];
  isSuperAdmin: boolean;
  initialInspectedUser?: FullUserInspectPayload | null;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    initialInspectedUser?.profile.id ?? null
  );
  const [inspectedUser, setInspectedUser] = useState<FullUserInspectPayload | null>(
    initialInspectedUser
  );
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [loadingUserId, setLoadingUserId] = useState<string | null>(null);

  const [freezeReason, setFreezeReason] = useState(
    initialInspectedUser?.control?.freeze_reason ?? ''
  );
  const [reviewNote, setReviewNote] = useState('');
  const [riskRating, setRiskRating] = useState('5');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [adjustCurrency, setAdjustCurrency] = useState<'A' | 'AR'>('AR');
  const [adjustDirection, setAdjustDirection] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'primary';
    showReason?: boolean;
    requireReason?: boolean;
    reasonLabel?: string;
    onConfirm: (reason: string) => Promise<void>;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');

  const filtered = players.filter((p) => {
    if (filterTab === 'active' && p.account_status !== 'active') return false;
    if (filterTab === 'suspended' && p.account_status !== 'suspended' && p.account_status !== 'banned') return false;
    if (filterTab === 'paused' && !p.is_paused) return false;
    if (filterTab === 'withdraw_paused' && !p.withdraw_paused) return false;
    if (filterTab === 'frozen' && !p.is_frozen) return false;

    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return true;
    return (
      p.user_code.includes(q) ||
      p.username.toLowerCase().includes(q) ||
      p.full_name.toLowerCase().includes(q) ||
      (p.freefire_uid ?? '').includes(q) ||
      (p.game_nickname ?? '').toLowerCase().includes(q) ||
      (p.email ?? '').toLowerCase().includes(q) ||
      (p.phone ?? '').toLowerCase().includes(q)
    );
  });

  const navigateToPlayerProfile = async (query: { userId?: string; code?: string }) => {
    if (query.userId) {
      setLoadingUserId(query.userId);
      router.push(`/admin/players/${query.userId}`);
      return;
    }
    if (query.code) {
      const localMatch = players.find((p) => p.user_code === query.code);
      if (localMatch) {
        setLoadingUserId(localMatch.id);
        router.push(`/admin/players/${localMatch.id}`);
        return;
      }
      setLoadingInspect(true);
      try {
        const res = await fetch(`/api/v1/admin/players?code=${encodeURIComponent(query.code)}`);
        const data = await res.json();
        if (!res.ok || !data?.profile?.id) {
          toast.error(data?.error || 'Could not find user profile');
          return;
        }
        router.push(`/admin/players/${data.profile.id}`);
      } finally {
        setLoadingInspect(false);
      }
    }
  };

  const openFullProfile = async (query: { userId?: string; code?: string }) => {
    setLoadingInspect(true);
    setLoadingUserId(query.userId ?? null);
    try {
      const qs = query.code
        ? `code=${encodeURIComponent(query.code)}`
        : `userId=${encodeURIComponent(query.userId ?? '')}`;
      const res = await fetch(`/api/v1/admin/players?${qs}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not load user profile');
        return;
      }
      setSelectedUserId(data.profile.id);
      setInspectedUser(data as FullUserInspectPayload);
      setFreezeReason(data.control?.freeze_reason ?? '');
      setDeleteConfirmText('');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } finally {
      setLoadingInspect(false);
      setLoadingUserId(null);
    }
  };

  const runModerationAction = async (
    userId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyId(userId);
    try {
      const res = await fetch('/api/v1/admin/players', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Action failed');
        return false;
      }
      toast.success(successMsg);
      router.refresh();
      if (selectedUserId === userId) {
        await openFullProfile({ userId });
      }
      return true;
    } finally {
      setBusyId(null);
    }
  };

  const setStatus = async (userId: string, accountStatus: AccountStatus) => {
    await runModerationAction(
      userId,
      { action: 'status', accountStatus, reason: `Admin status change to ${accountStatus}` },
      `Account updated to ${accountStatus}`
    );
  };

  const revokeRole = async (userId: string, role: AdminRole) => {
    setBusyId(userId);
    try {
      const res = await fetch(`/api/v1/admin/players?userId=${userId}&role=${role}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Revoke failed');
      else {
        toast.success(`Revoked ${role}`);
        router.refresh();
        if (selectedUserId === userId) await openFullProfile({ userId });
      }
    } finally {
      setBusyId(null);
    }
  };

  const deleteAccount = async (userId: string) => {
    if (deleteConfirmText.trim() !== 'DELETE') {
      toast.error('Type DELETE exactly to confirm permanent account deletion.');
      return;
    }
    setBusyId(userId);
    try {
      const res = await fetch(
        `/api/v1/admin/players?action=delete_account&userId=${encodeURIComponent(userId)}&confirm=DELETE`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Account delete failed');
        return;
      }
      toast.success('User account deleted permanently');
      setSelectedUserId(null);
      setInspectedUser(null);
      router.push('/admin/players');
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const copyText = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  };

  const cleanNumericSearch = search.trim().replace(/\D/g, '');

  return (
    <div className="space-y-6">
      {!inspectedUser && (
        <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle>User Profiles, 6-Digit Unique IDs &amp; Moderation ({filtered.length})</CardTitle>
            <CardDescription className="mt-1">
              Every user has an auto-generated 6-digit Unique Code. Search by 6-digit ID, username, email, phone, or FF UID to inspect full profile, reviews, reports, suspend, pause, freeze, notify, or delete.
            </CardDescription>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 6-digit ID (#482910), name, email, FF UID..."
                className="pl-9"
              />
            </div>
            {cleanNumericSearch.length === 6 && (
              <Button
                size="sm"
                variant="secondary"
                disabled={loadingInspect}
                onClick={() => void navigateToPlayerProfile({ code: cleanNumericSearch })}
              >
                <Eye className="h-4 w-4 text-cyan-300" /> Lookup #{cleanNumericSearch}
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Quick Status Filters */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', `All (${players.length})`],
                ['active', 'Active'],
                ['suspended', 'Suspended / Banned'],
                ['paused', 'Account Paused'],
                ['withdraw_paused', 'Withdraw Paused'],
                ['frozen', 'Frozen'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  filterTab === key
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filtered.map((p) => (
              <div
                key={p.id}
                onClick={() => {
                  if (!loadingInspect) void navigateToPlayerProfile({ userId: p.id });
                }}
                className="flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 transition hover:border-cyan-400/60 hover:bg-slate-900/70"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                      ID #{p.user_code}
                    </span>
                    <p className="font-semibold text-white">
                      {p.full_name || p.username}{' '}
                      <span className="text-xs text-slate-400">(@{p.username})</span>
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigator.clipboard?.writeText(p.user_code);
                        toast.success(`Copied ID #${p.user_code}`);
                      }}
                      className="text-slate-500 hover:text-amber-300 cursor-pointer"
                      title="Copy 6-Digit User ID"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="text-xs text-cyan-300">
                    FF UID: {p.freefire_uid || 'N/A'} • IGN: {p.game_nickname || 'N/A'}
                    {typeof p.ff_level === 'number' ? ` • Lv.${p.ff_level}` : ''}
                    {p.email ? ` • ${p.email}` : ''}
                    {p.phone ? ` • ${p.phone}` : ''}
                  </p>

                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge variant={p.account_status === 'active' ? 'success' : 'danger'}>
                      {p.account_status}
                    </Badge>
                    {p.is_frozen && <Badge variant="danger">Frozen</Badge>}
                    {p.is_paused && <Badge variant="warning">Paused</Badge>}
                    {p.withdraw_paused && <Badge variant="warning">Withdraw Paused</Badge>}
                    <Badge variant="default">{p.balance ?? 0} A / {p.ar_balance ?? 0} AR</Badge>
                    {(p.dispute_count ?? 0) > 0 && (
                      <Badge variant="danger">{p.dispute_count} Report(s)</Badge>
                    )}
                    {(p.admin_notes_count ?? 0) > 0 && (
                      <Badge variant="muted">{p.admin_notes_count} Review(s)</Badge>
                    )}
                    {p.user_roles.map((r) => (
                      <Badge key={r.role} variant="purple">
                        {r.role}{' '}
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void revokeRole(p.id, r.role);
                            }}
                            className="ml-1 text-rose-300 hover:text-white cursor-pointer"
                            title="Revoke role"
                          >
                            ×
                          </button>
                        )}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 whitespace-nowrap"
                    asChild
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link href={`/admin/players/${p.id}`}>
                      <Eye className="h-3.5 w-3.5 text-cyan-300" />{' '}
                      {loadingUserId === p.id ? 'Opening...' : 'Full Profile'}
                    </Link>
                  </Button>

                  {p.account_status === 'active' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 whitespace-nowrap"
                      disabled={busyId === p.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void setStatus(p.id, 'suspended');
                      }}
                    >
                      Suspend
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8 whitespace-nowrap"
                      disabled={busyId === p.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void setStatus(p.id, 'active');
                      }}
                    >
                      <CheckCircle className="h-3.5 w-3.5" /> Restore
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      )}

      {/* Full Player Profile & Admin Controls */}
      {inspectedUser && (
        <Card className="border-cyan-500/40 bg-slate-950/90 shadow-2xl">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="warning">ID #{inspectedUser.userCode}</Badge>
                <Badge variant={inspectedUser.profile.account_status === 'active' ? 'success' : 'danger'}>
                  {inspectedUser.profile.account_status}
                </Badge>
                {inspectedUser.control.is_frozen && <Badge variant="danger">FROZEN</Badge>}
                {inspectedUser.control.is_paused && <Badge variant="warning">PAUSED</Badge>}
                {inspectedUser.control.withdraw_paused && <Badge variant="warning">WITHDRAW PAUSED</Badge>}
              </div>
              <CardTitle className="flex flex-wrap items-baseline gap-2 text-xl text-white sm:text-2xl">
                <span>{inspectedUser.profile.full_name || inspectedUser.profile.username}</span>
                <span className="text-sm font-normal text-slate-400">
                  @{inspectedUser.profile.username}
                </span>
              </CardTitle>
              <CardDescription className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Joined {new Date(inspectedUser.profile.created_at).toLocaleDateString()}</span>
                <span>&bull;</span>
                <button
                  type="button"
                  onClick={() => copyText(inspectedUser.profile.id, 'User UUID')}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] text-slate-400 hover:text-cyan-300"
                >
                  UUID: {inspectedUser.profile.id.slice(0, 8)}&hellip;
                  <Copy className="h-3 w-3" />
                </button>
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="shrink-0 whitespace-nowrap"
              asChild
            >
              <Link href="/admin/players">
                <ArrowLeft className="h-4 w-4" /> Back to Players
              </Link>
            </Button>
          </CardHeader>

          <CardContent className="space-y-5 pt-5">
            {/* Compact 4-Card Summary */}
            <div className="grid gap-3 text-xs sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Contact</p>
                <p className="mt-1 truncate font-semibold text-white" title={inspectedUser.authUser?.email || ''}>
                  {inspectedUser.authUser?.email || 'No email'}
                </p>
                <p className="mt-0.5 font-mono text-cyan-300">{inspectedUser.authUser?.phone || 'No phone'}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Free Fire ID</p>
                <p className="mt-1 truncate font-semibold text-white">
                  {inspectedUser.profile.game_nickname || 'Not set'}
                  {typeof inspectedUser.profile.ff_level === 'number'
                    ? ` • Lv.${inspectedUser.profile.ff_level}`
                    : ''}
                </p>
                <p className="mt-0.5 font-mono text-amber-300">
                  {inspectedUser.profile.freefire_uid ? (
                    <button
                      type="button"
                      onClick={() => copyText(inspectedUser.profile.freefire_uid ?? '', 'FF UID')}
                      className="inline-flex cursor-pointer items-center gap-1 hover:underline"
                    >
                      <span>UID: {inspectedUser.profile.freefire_uid}</span>
                      <Copy className="h-3 w-3 opacity-75" />
                    </button>
                  ) : (
                    'UID: Not set'
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Wallet</p>
                <p className="mt-1 font-semibold text-emerald-300">
                  {inspectedUser.wallet?.balance ?? 0} A &bull;{' '}
                  <span className="text-cyan-300">{inspectedUser.wallet?.ar_balance ?? 0} AR</span>
                </p>
                <p className="mt-0.5 text-slate-400">
                  Earned {inspectedUser.wallet?.total_earned ?? 0} &bull; Withdrawn ₹{inspectedUser.wallet?.total_withdrawn ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Match Stats</p>
                <p className="mt-1 font-semibold text-white">
                  {inspectedUser.stats?.matchesJoined ?? 0} Joined &bull;{' '}
                  <span className="text-emerald-300">{inspectedUser.stats?.matchesWon ?? 0}W</span> /{' '}
                  <span className="text-rose-300">{inspectedUser.stats?.matchesLost ?? 0}L</span>
                </p>
                <p className="mt-0.5 text-slate-400">
                  Reports{' '}
                  <span className="text-rose-300">{inspectedUser.stats?.reportsAgainstCount ?? 0}</span>/
                  {inspectedUser.stats?.reportsSubmittedCount ?? 0} &bull; Feedback {inspectedUser.stats?.feedbackCount ?? 0}
                </p>
              </div>
            </div>

            {/* 2-Column Primary Admin Controls */}
            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left: Organized Account Controls */}
              <div className="space-y-3 rounded-xl border border-rose-500/25 bg-slate-900/50 p-4 lg:col-span-5">
                <p className="text-xs font-bold uppercase tracking-wider text-rose-300">
                  Account &amp; Access Controls
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant={inspectedUser.profile.account_status === 'suspended' ? 'secondary' : 'outline'}
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 w-full justify-start gap-2 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      const nextSt = inspectedUser.profile.account_status === 'suspended' ? 'active' : 'suspended';
                      setActionReason('');
                      setConfirmState({
                        title: `${nextSt === 'suspended' ? 'Suspend' : 'Unsuspend'} Player #${inspectedUser.userCode}?`,
                        description: `User @${inspectedUser.profile.username} will be ${nextSt === 'suspended' ? 'blocked from matches and wallet actions' : 'restored to active status'}.`,
                        confirmLabel: nextSt === 'suspended' ? 'Confirm Suspend' : 'Confirm Restore',
                        variant: nextSt === 'suspended' ? 'warning' : 'primary',
                        showReason: true,
                        onConfirm: async (r) => {
                          await runModerationAction(
                            inspectedUser.profile.id,
                            { action: 'status', accountStatus: nextSt, reason: r || `Admin ${nextSt}` },
                            `Account updated to ${nextSt}`
                          );
                        },
                      });
                    }}
                  >
                    <UserCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {inspectedUser.profile.account_status === 'suspended' ? 'Unsuspend' : 'Suspend'}
                    </span>
                  </Button>

                  <Button
                    size="sm"
                    variant={inspectedUser.control.is_paused ? 'secondary' : 'outline'}
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 w-full justify-start gap-2 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      const nextPause = !inspectedUser.control.is_paused;
                      setActionReason('');
                      setConfirmState({
                        title: `${nextPause ? 'Pause' : 'Resume'} Player #${inspectedUser.userCode}?`,
                        description: nextPause
                          ? 'Blocks match joins while keeping account data safe.'
                          : 'Resumes normal match joining for this player.',
                        confirmLabel: nextPause ? 'Confirm Pause' : 'Confirm Resume',
                        variant: nextPause ? 'warning' : 'primary',
                        showReason: true,
                        onConfirm: async (r) => {
                          await runModerationAction(
                            inspectedUser.profile.id,
                            { action: 'toggle_pause', isPaused: nextPause, reason: r || undefined },
                            nextPause ? 'Account paused' : 'Account resumed'
                          );
                        },
                      });
                    }}
                  >
                    <PauseCircle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="truncate">{inspectedUser.control.is_paused ? 'Resume' : 'Pause'}</span>
                  </Button>

                  <Button
                    size="sm"
                    variant={inspectedUser.control.withdraw_paused ? 'secondary' : 'outline'}
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 w-full justify-start gap-2 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      const nextWd = !inspectedUser.control.withdraw_paused;
                      setActionReason('');
                      setConfirmState({
                        title: `${nextWd ? 'Pause Withdrawals' : 'Resume Withdrawals'} for #${inspectedUser.userCode}?`,
                        description: nextWd
                          ? 'Player can still play matches, but withdrawal requests are paused.'
                          : 'Allows player to request withdrawals again.',
                        confirmLabel: nextWd ? 'Pause Withdraw' : 'Resume Withdraw',
                        variant: nextWd ? 'warning' : 'primary',
                        showReason: true,
                        onConfirm: async (r) => {
                          await runModerationAction(
                            inspectedUser.profile.id,
                            { action: 'toggle_withdraw_pause', withdrawPaused: nextWd, reason: r || undefined },
                            nextWd ? 'Withdrawals paused' : 'Withdrawals resumed'
                          );
                        },
                      });
                    }}
                  >
                    <Wallet className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span className="truncate">
                      {inspectedUser.control.withdraw_paused ? 'Resume Withdraw' : 'Withdraw Pause'}
                    </span>
                  </Button>

                  <Button
                    size="sm"
                    variant={inspectedUser.control.is_frozen ? 'secondary' : 'destructive'}
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 w-full justify-start gap-2 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      const nextFreeze = !inspectedUser.control.is_frozen;
                      setActionReason(freezeReason);
                      setConfirmState({
                        title: `${nextFreeze ? 'Freeze Account' : 'Unfreeze Account'} #${inspectedUser.userCode}?`,
                        description: nextFreeze
                          ? 'Freezes wallet actions and match participation.'
                          : 'Restores normal wallet access.',
                        confirmLabel: nextFreeze ? 'Confirm Freeze' : 'Confirm Unfreeze',
                        variant: nextFreeze ? 'danger' : 'primary',
                        showReason: true,
                        requireReason: nextFreeze,
                        reasonLabel: 'Freeze Reason',
                        onConfirm: async (r) => {
                          setFreezeReason(r);
                          await runModerationAction(
                            inspectedUser.profile.id,
                            { action: 'toggle_freeze', isFrozen: nextFreeze, freezeReason: r },
                            nextFreeze ? 'Account frozen' : 'Account unfrozen'
                          );
                        },
                      });
                    }}
                  >
                    <Snowflake className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {inspectedUser.control.is_frozen ? 'Unfreeze' : 'Account Freeze'}
                    </span>
                  </Button>

                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 w-full justify-start gap-2 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      setActionReason('');
                      setConfirmState({
                        title: `Permanent Ban #${inspectedUser.userCode}?`,
                        description: 'Permanently bans @' + inspectedUser.profile.username + ' from Squad War.',
                        confirmLabel: 'Confirm Ban',
                        variant: 'danger',
                        showReason: true,
                        requireReason: true,
                        onConfirm: async (r) => {
                          await runModerationAction(
                            inspectedUser.profile.id,
                            { action: 'status', accountStatus: 'banned', reason: r },
                            'Account permanently banned'
                          );
                        },
                      });
                    }}
                  >
                    <Ban className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Permanent Ban</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 w-full justify-start gap-2 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      setActionReason('');
                      setConfirmState({
                        title: `Restore All Restrictions for #${inspectedUser.userCode}?`,
                        description: 'Clears suspension, account pause, withdrawal pause, and freeze.',
                        confirmLabel: 'Restore All',
                        variant: 'primary',
                        onConfirm: async () => {
                          await runModerationAction(
                            inspectedUser.profile.id,
                            { action: 'restore_all' },
                            'Cleared all suspensions, pauses & freezes'
                          );
                        },
                      });
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    <span className="truncate">Restore All</span>
                  </Button>
                </div>

                <Input
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  placeholder="Optional moderation note..."
                  className="h-9 text-xs"
                />
              </div>

              {/* Right: Wallet Editor + Quick Notification */}
              <div className="space-y-4 lg:col-span-7">
                <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                      <Coins className="h-4 w-4 shrink-0" /> Edit Wallet Balance
                    </p>
                    <span className="font-mono text-xs text-slate-300">
                      <strong className="text-emerald-300">{inspectedUser.wallet?.balance ?? 0} A</strong> &bull;{' '}
                      <strong className="text-cyan-300">{inspectedUser.wallet?.ar_balance ?? 0} AR</strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Token Currency"
                      value={adjustCurrency}
                      onChange={(e) => setAdjustCurrency(e.target.value === 'A' ? 'A' : 'AR')}
                      className="h-9 min-w-[116px] shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-white"
                    >
                      <option value="AR">AR Tokens</option>
                      <option value="A">A Tokens</option>
                    </select>
                    <select
                      aria-label="Wallet Adjustment Direction"
                      value={adjustDirection}
                      onChange={(e) => setAdjustDirection(e.target.value === 'debit' ? 'debit' : 'credit')}
                      className="h-9 min-w-[112px] shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-white"
                    >
                      <option value="credit">+ Increase</option>
                      <option value="debit">- Decrease</option>
                    </select>
                    <Input
                      type="number"
                      min={1}
                      max={10000}
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder="Amount"
                      className="h-9 w-24 shrink-0 font-mono text-xs"
                    />
                    <Input
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Reason (min 5 chars)"
                      className="h-9 min-w-[170px] flex-1 text-xs"
                    />
                    <Button
                      size="sm"
                      disabled={busyId === inspectedUser.profile.id}
                      onClick={() => {
                        const amt = Math.round(Number(adjustAmount || 0));
                        if (!Number.isFinite(amt) || amt < 1 || amt > 10000) {
                          toast.error('Enter token amount between 1 and 10,000.');
                          return;
                        }
                        if (adjustReason.trim().length < 5) {
                          toast.error('Enter an audit reason (at least 5 characters).');
                          return;
                        }
                        setActionReason('');
                        setConfirmState({
                          title: `${adjustDirection === 'credit' ? 'Increase (+)' : 'Decrease (-)'} ${amt} ${adjustCurrency} Tokens?`,
                          description: `${adjustDirection === 'credit' ? 'Credit' : 'Debit'} ${amt} ${adjustCurrency} Tokens ${adjustDirection === 'credit' ? 'to' : 'from'} @${inspectedUser.profile.username} (#${inspectedUser.userCode}). Reason: "${adjustReason.trim()}"`,
                          confirmLabel: `Confirm ${adjustDirection === 'credit' ? 'Increase' : 'Decrease'}`,
                          variant: adjustDirection === 'debit' ? 'danger' : 'primary',
                          onConfirm: async () => {
                            const ok = await runModerationAction(
                              inspectedUser.profile.id,
                              {
                                action: 'adjust_tokens',
                                tokenCurrency: adjustCurrency,
                                direction: adjustDirection,
                                amount: amt,
                                reason: adjustReason.trim(),
                              },
                              `Updated wallet (${adjustDirection === 'credit' ? '+' : '-'}${amt} ${adjustCurrency})`
                            );
                            if (ok) {
                              setAdjustAmount('');
                              setAdjustReason('');
                            }
                          },
                        });
                      }}
                      className="h-9 shrink-0 whitespace-nowrap px-4"
                    >
                      Apply Tokens
                    </Button>
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                      <BellRing className="h-4 w-4 shrink-0" /> Send Alert to #{inspectedUser.userCode}
                    </p>
                    <Button
                      size="sm"
                      disabled={busyId === inspectedUser.profile.id}
                      className="h-8 shrink-0 whitespace-nowrap px-3 text-xs"
                      onClick={() => {
                        if (notifTitle.trim().length < 2 || notifMessage.trim().length < 4) {
                          toast.error('Notification title and message are required.');
                          return;
                        }
                        setActionReason('');
                        setConfirmState({
                          title: `Send Notification to Player #${inspectedUser.userCode}?`,
                          description: `Title: "${notifTitle.trim()}" — Sends in-app & Web Push alert.`,
                          confirmLabel: 'Confirm & Send',
                          variant: 'primary',
                          onConfirm: async () => {
                            const ok = await runModerationAction(
                              inspectedUser.profile.id,
                              {
                                action: 'send_notification',
                                notificationTitle: notifTitle,
                                notificationMessage: notifMessage,
                              },
                              `Notification sent to #${inspectedUser.userCode}`
                            );
                            if (ok) {
                              setNotifTitle('');
                              setNotifMessage('');
                            }
                          },
                        });
                      }}
                    >
                      <BellRing className="h-3.5 w-3.5" /> Send Push + Alert
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-12">
                    <Input
                      value={notifTitle}
                      onChange={(e) => setNotifTitle(e.target.value)}
                      placeholder="Alert title"
                      className="h-9 text-xs sm:col-span-4"
                    />
                    <Input
                      value={notifMessage}
                      onChange={(e) => setNotifMessage(e.target.value)}
                      placeholder="Message or reward notice..."
                      className="h-9 text-xs sm:col-span-8"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Admin Trust Notes + Activity Grids */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <MessageSquarePlus className="h-4 w-4" /> Trust Rating &amp; Notes
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Trust Rating"
                    value={riskRating}
                    onChange={(e) => setRiskRating(e.target.value)}
                    className="h-9 min-w-[126px] shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-amber-300"
                  >
                    <option value="5">5★ Trusted</option>
                    <option value="4">4★ Good</option>
                    <option value="3">3★ Neutral</option>
                    <option value="2">2★ Watchlist</option>
                    <option value="1">1★ High Risk</option>
                  </select>
                  <Input
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Admin review note..."
                    className="h-9 min-w-[140px] flex-1 text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={busyId === inspectedUser.profile.id}
                    className="h-9 shrink-0 whitespace-nowrap px-3 text-xs"
                    onClick={async () => {
                      const ok = await runModerationAction(
                        inspectedUser.profile.id,
                        {
                          action: 'add_review',
                          reviewNote,
                          riskRating: Number(riskRating),
                        },
                        'Admin review note saved'
                      );
                      if (ok) setReviewNote('');
                    }}
                  >
                    Save
                  </Button>
                </div>

                <div className="max-h-36 space-y-2 overflow-y-auto pr-1 text-xs">
                  {inspectedUser.control.admin_notes.length === 0 ? (
                    <p className="text-slate-500">No notes yet.</p>
                  ) : (
                    inspectedUser.control.admin_notes.map((n) => (
                      <div key={n.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                        <div className="flex items-center justify-between text-[11px] text-amber-300">
                          <span>{n.rating ? `${n.rating}★ Trust` : 'Note'}</span>
                          <span className="text-slate-500">{new Date(n.created_at).toLocaleString()}</span>
                        </div>
                        <p className="mt-1 text-slate-200">{n.note}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-cyan-300">
                  <Trophy className="h-4 w-4" /> Matches ({inspectedUser.joinedMatches?.length ?? 0}) &bull;{' '}
                  <span className="text-emerald-300">{inspectedUser.stats?.matchesWon ?? 0}W</span> /{' '}
                  <span className="text-rose-300">{inspectedUser.stats?.matchesLost ?? 0}L</span>
                </p>
                {!inspectedUser.joinedMatches || inspectedUser.joinedMatches.length === 0 ? (
                  <p className="text-slate-500">No matches joined.</p>
                ) : (
                  <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {inspectedUser.joinedMatches.map((m) => (
                      <div key={m.registrationId} className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-white">{m.tournamentTitle}</span>
                          <Badge
                            variant={
                              m.outcome === 'won'
                                ? 'success'
                                : m.outcome === 'lost'
                                  ? 'danger'
                                  : m.outcome === 'cancelled'
                                    ? 'muted'
                                    : 'warning'
                            }
                          >
                            {m.outcome === 'won' ? `WON +${m.wonTokens} A` : m.outcome.toUpperCase()}
                          </Badge>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-slate-400">
                          Seat #{m.seatNumber ?? '?'} &bull; {m.mode.toUpperCase()} &bull; {m.entryPaid}{' '}
                          {m.currency ?? 'Tokens'} &bull; {m.submittedIgn} ({m.submittedUid})
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-violet-300">
                  <MessageSquare className="h-4 w-4" /> Support ({inspectedUser.stats?.feedbackCount ?? 0})
                </p>
                {!inspectedUser.feedbackThreads || inspectedUser.feedbackThreads.length === 0 ? (
                  <p className="text-slate-500">No support messages.</p>
                ) : (
                  <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {inspectedUser.feedbackThreads.map((th) => (
                      <div key={th.id} className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-white">{th.subject}</span>
                          <Badge variant="muted">{th.status}</Badge>
                        </div>
                        {th.messages.slice(-2).map((msg) => (
                          <p key={msg.id} className="text-slate-300">
                            <span className="font-mono text-[10px] text-cyan-300 uppercase">[{msg.sender_role}] </span>
                            {msg.body}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-rose-300">
                  <Flag className="h-4 w-4" /> Reports ({inspectedUser.stats?.reportsAgainstCount ?? 0}/
                  {inspectedUser.stats?.reportsSubmittedCount ?? 0}) &bull; Disputes ({inspectedUser.disputes.length})
                </p>
                <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                  {inspectedUser.playerReports?.againstUser.map((rp) => (
                    <div key={rp.id} className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="danger">BY @{rp.reporterUsername}</Badge>
                        <span className="text-slate-400">{new Date(rp.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="mt-1 font-semibold text-white">{rp.tournamentTitle} ({rp.reasonCategory})</p>
                      <p className="mt-0.5 text-slate-200">{rp.reasonDetail}</p>
                    </div>
                  ))}
                  {inspectedUser.playerReports?.submittedByUser.map((rp) => (
                    <div key={rp.id} className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-2.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="warning">AGAINST @{rp.reportedUsername}</Badge>
                        <span className="text-slate-400">{new Date(rp.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="mt-1 font-semibold text-white">{rp.tournamentTitle} ({rp.reasonCategory})</p>
                      <p className="mt-0.5 text-slate-200">{rp.reasonDetail}</p>
                    </div>
                  ))}
                  {inspectedUser.disputes.map((d) => (
                    <div key={d.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                      <div className="flex items-center justify-between">
                        <Badge variant={d.status === 'resolved' || d.status === 'accepted' ? 'success' : 'warning'}>
                          {d.status}
                        </Badge>
                        <span className="text-slate-500">{new Date(d.created_at).toLocaleDateString()}</span>
                      </div>
                      <p className="mt-1 text-slate-200">{d.reason}</p>
                      {d.resolution && <p className="mt-1 text-cyan-300">{d.resolution}</p>}
                    </div>
                  ))}
                  {(!inspectedUser.playerReports ||
                    (inspectedUser.playerReports.againstUser.length === 0 &&
                      inspectedUser.playerReports.submittedByUser.length === 0)) &&
                    inspectedUser.disputes.length === 0 && (
                      <p className="text-slate-500">No reports or disputes.</p>
                    )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-emerald-300">
                  <Wallet className="h-4 w-4" /> Wallet Activity
                </p>
                {inspectedUser.transactions.length === 0 && inspectedUser.withdrawals.length === 0 ? (
                  <p className="text-slate-500">No transactions yet.</p>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {inspectedUser.transactions.slice(0, 8).map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between gap-2 rounded bg-slate-950/70 px-2.5 py-1.5">
                        <span className="truncate text-slate-300">{tx.description}</span>
                        <span className={`shrink-0 font-mono font-bold ${tx.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} {tx.token_currency ?? 'A'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Danger Zone: Super Admin Account Delete */}
            {isSuperAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/20 px-4 py-3">
                <div className="text-xs">
                  <p className="font-bold text-rose-300">Danger Zone — Delete Account #{inspectedUser.userCode}</p>
                  <p className="text-slate-400">Type DELETE to permanently remove auth &amp; profile.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE"
                    className="h-9 w-28 border-rose-500/40 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-9 whitespace-nowrap"
                    disabled={busyId === inspectedUser.profile.id || deleteConfirmText !== 'DELETE'}
                    onClick={() => deleteAccount(inspectedUser.profile.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete Account
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        showReason={confirmState?.showReason}
        requireReason={confirmState?.requireReason}
        reasonLabel={confirmState?.reasonLabel}
        reasonValue={actionReason}
        onReasonChange={setActionReason}
        busy={busyId !== null}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          await confirmState.onConfirm(actionReason.trim());
          setConfirmState(null);
        }}
      />
    </div>
  );
}

'use client';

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
  FileWarning,
  MessageSquarePlus,
  UserCheck,
  Copy,
  Eye,
  X,
  RotateCcw,
  Coins,
  Trophy,
  MessageSquare,
  Flag,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import type { AccountStatus, AdminRole, Profile } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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

interface FullUserInspectPayload {
  profile: Profile;
  userCode: string;
  authUser: {
    email: string | null;
    phone: string | null;
    last_sign_in_at: string | null;
  } | null;
  roles: Array<{ role: AdminRole; created_at: string }>;
  control: {
    user_code: string;
    is_paused: boolean;
    withdraw_paused: boolean;
    is_frozen: boolean;
    freeze_reason: string | null;
    admin_notes: Array<{
      id: string;
      note: string;
      rating?: number;
      author: string;
      created_at: string;
    }>;
  };
  wallet: {
    balance: number;
    ar_balance?: number;
    reserved_balance?: number;
    total_earned: number;
    total_withdrawn: number;
    total_paid_inr: number;
  } | null;
  transactions: Array<{
    id: string;
    type: string;
    amount: number;
    token_currency?: string;
    description: string;
    created_at: string;
  }>;
  withdrawals: Array<{
    id: string;
    amount: number;
    upi_id: string;
    status: string;
    created_at: string;
  }>;
  disputes: Array<{
    id: string;
    reason: string;
    status: string;
    resolution: string | null;
    created_at: string;
  }>;
  tickets: Array<{
    id: string;
    ticket_code: string;
    status: string;
    issued_at: string;
  }>;
  stats?: {
    matchesJoined: number;
    matchesWon: number;
    matchesLost: number;
    totalWonTokens: number;
    totalEntrySpent: number;
    feedbackCount: number;
    reportsSubmittedCount: number;
    reportsAgainstCount: number;
  };
  joinedMatches?: Array<{
    registrationId: string;
    tournamentId: string;
    tournamentTitle: string;
    mode: string;
    map: string;
    tournamentStatus: string;
    startAt: string;
    seatNumber: number | null;
    submittedIgn: string;
    submittedUid: string;
    entryPaid: number;
    currency: 'A' | 'AR' | null;
    outcome: 'won' | 'lost' | 'active' | 'cancelled';
    wonTokens: number;
    placement: number | null;
    kills: number | null;
  }>;
  feedbackThreads?: Array<{
    id: string;
    subject: string;
    category: string;
    status: string;
    lastMessageAt: string;
    messages: Array<{ id: string; sender_role: string; body: string; created_at: string }>;
  }>;
  playerReports?: {
    submittedByUser: Array<{
      id: string;
      tournamentTitle: string;
      reportedUsername: string;
      reportedFfIgn: string;
      reportedFfUid: string;
      reasonCategory: string;
      reasonDetail: string;
      status: string;
      createdAt: string;
    }>;
    againstUser: Array<{
      id: string;
      tournamentTitle: string;
      reporterUsername: string;
      reasonCategory: string;
      reasonDetail: string;
      status: string;
      createdAt: string;
    }>;
  };
  auditLogs: Array<{
    id: string;
    action: string;
    reason: string | null;
    created_at: string;
  }>;
}

type FilterTab = 'all' | 'active' | 'suspended' | 'paused' | 'withdraw_paused' | 'frozen';

export function AdminPlayerManager({
  players,
  isSuperAdmin,
}: {
  players: PlayerDirectoryEntry[];
  isSuperAdmin: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [inspectedUser, setInspectedUser] = useState<FullUserInspectPayload | null>(null);
  const [loadingInspect, setLoadingInspect] = useState(false);

  const [freezeReason, setFreezeReason] = useState('');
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

  const openFullProfile = async (query: { userId?: string; code?: string }) => {
    setLoadingInspect(true);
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
    } finally {
      setLoadingInspect(false);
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

  const grantRole = async (userId: string, role: AdminRole) => {
    setBusyId(userId);
    try {
      const res = await fetch('/api/v1/admin/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Role assignment failed');
      else {
        toast.success(`Granted ${role}`);
        router.refresh();
        if (selectedUserId === userId) await openFullProfile({ userId });
      }
    } finally {
      setBusyId(null);
    }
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
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const cleanNumericSearch = search.trim().replace(/\D/g, '');

  return (
    <div className="space-y-6">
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
                onClick={() => openFullProfile({ code: cleanNumericSearch })}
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
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition ${
                  selectedUserId === p.id
                    ? 'border-cyan-400/70 bg-cyan-950/20'
                    : 'border-slate-800 bg-slate-950/60'
                }`}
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
                      onClick={() => {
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
                            onClick={() => revokeRole(p.id, r.role)}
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

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={loadingInspect}
                    onClick={() => openFullProfile({ userId: p.id })}
                  >
                    <Eye className="h-3.5 w-3.5 text-cyan-300" /> Full Profile
                  </Button>

                  {p.account_status === 'active' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === p.id}
                      onClick={() => setStatus(p.id, 'suspended')}
                    >
                      Suspend
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === p.id}
                      onClick={() => setStatus(p.id, 'active')}
                    >
                      <CheckCircle className="h-3.5 w-3.5" /> Restore
                    </Button>
                  )}

                  {isSuperAdmin && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          grantRole(p.id, e.target.value as AdminRole);
                          e.target.value = '';
                        }
                      }}
                      className="h-9 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs text-slate-200"
                    >
                      <option value="">+ Grant Role</option>
                      <option value="moderator">moderator</option>
                      <option value="tournament_manager">tournament_manager</option>
                      <option value="super_admin">super_admin</option>
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Full 360° User Profile & Control Inspector */}
      {inspectedUser && (
        <Card className="border-cyan-500/40 bg-slate-950/90 shadow-2xl">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="warning">USER ID #{inspectedUser.userCode}</Badge>
                <Badge variant={inspectedUser.profile.account_status === 'active' ? 'success' : 'danger'}>
                  {inspectedUser.profile.account_status}
                </Badge>
                {inspectedUser.control.is_frozen && <Badge variant="danger">FROZEN</Badge>}
                {inspectedUser.control.is_paused && <Badge variant="warning">PAUSED</Badge>}
                {inspectedUser.control.withdraw_paused && <Badge variant="warning">WITHDRAW PAUSED</Badge>}
              </div>
              <CardTitle className="mt-2 text-2xl text-white">
                {inspectedUser.profile.full_name || inspectedUser.profile.username}{' '}
                <span className="text-sm font-normal text-slate-400">
                  (@{inspectedUser.profile.username})
                </span>
              </CardTitle>
              <CardDescription className="mt-1">
                UUID: {inspectedUser.profile.id} • Joined{' '}
                {new Date(inspectedUser.profile.created_at).toLocaleDateString()}
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedUserId(null);
                setInspectedUser(null);
              }}
            >
              <X className="h-4 w-4" /> Close
            </Button>
          </CardHeader>

          <CardContent className="space-y-6 pt-6">
            {/* Identity + Wallet Telemetry */}
            <div className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-slate-400">Email &amp; Phone</p>
                <p className="mt-1 font-semibold text-white">
                  {inspectedUser.authUser?.email || 'No email'}
                </p>
                <p className="text-cyan-300">{inspectedUser.authUser?.phone || 'No phone'}</p>
              </div>
              <div>
                <p className="text-slate-400">Free Fire Identity</p>
                <p className="mt-1 font-semibold text-white">
                  IGN: {inspectedUser.profile.game_nickname || 'Not set'}
                </p>
                <p className="font-mono text-amber-300">
                  UID: {inspectedUser.profile.freefire_uid || 'Not set'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Token Wallet</p>
                <p className="mt-1 font-semibold text-emerald-300">
                  {inspectedUser.wallet?.balance ?? 0} A Tokens • {inspectedUser.wallet?.ar_balance ?? 0} AR
                </p>
                <p className="text-slate-400">
                  Earned: {inspectedUser.wallet?.total_earned ?? 0} • Withdrawn: ₹{inspectedUser.wallet?.total_withdrawn ?? 0}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Matches, Feedback &amp; Reports</p>
                <p className="mt-1 font-semibold text-white">
                  Joined: {inspectedUser.stats?.matchesJoined ?? 0} &bull;{' '}
                  <span className="text-emerald-300">Won: {inspectedUser.stats?.matchesWon ?? 0}</span> &bull;{' '}
                  <span className="text-rose-300">Lost: {inspectedUser.stats?.matchesLost ?? 0}</span>
                </p>
                <p className="text-slate-400">
                  Feedback: {inspectedUser.stats?.feedbackCount ?? 0} &bull; Reports In/Out:{' '}
                  <span className="text-rose-300">{inspectedUser.stats?.reportsAgainstCount ?? 0}</span>/
                  {inspectedUser.stats?.reportsSubmittedCount ?? 0}
                </p>
              </div>
            </div>

            {/* Direct Admin Token Editor (Increase / Decrease A or AR Tokens) */}
            <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Coins className="h-4 w-4" /> Edit Player Token Balance (Increase / Decrease)
                </p>
                <span className="text-xs text-slate-300">
                  Current: <strong className="text-emerald-300">{inspectedUser.wallet?.balance ?? 0} A</strong> &bull;{' '}
                  <strong className="text-cyan-300">{inspectedUser.wallet?.ar_balance ?? 0} AR</strong>
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-12">
                <select
                  value={adjustCurrency}
                  onChange={(e) => setAdjustCurrency(e.target.value === 'A' ? 'A' : 'AR')}
                  className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-white sm:col-span-2"
                >
                  <option value="AR">AR Tokens (Play)</option>
                  <option value="A">A Tokens (Withdrawable)</option>
                </select>
                <select
                  value={adjustDirection}
                  onChange={(e) => setAdjustDirection(e.target.value === 'debit' ? 'debit' : 'credit')}
                  className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-white sm:col-span-2"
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
                  placeholder="Tokens (1-10000)"
                  className="h-9 font-mono text-xs sm:col-span-2"
                />
                <Input
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Audit reason (min 5 chars, e.g. Match correction / refund)"
                  className="h-9 text-xs sm:col-span-4"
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
                  className="h-9 sm:col-span-2"
                >
                  Apply Tokens
                </Button>
              </div>
            </div>

            {/* 1-Click Account Controls */}
            <div className="space-y-3 rounded-xl border border-rose-500/25 bg-slate-900/40 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-rose-300">
                Admin Account &amp; Financial Moderation Controls
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={inspectedUser.profile.account_status === 'suspended' ? 'secondary' : 'outline'}
                  disabled={busyId === inspectedUser.profile.id}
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
                  <UserCheck className="h-3.5 w-3.5" />
                  {inspectedUser.profile.account_status === 'suspended' ? 'Unsuspend Account' : 'Suspend Account'}
                </Button>

                <Button
                  size="sm"
                  variant={inspectedUser.control.is_paused ? 'secondary' : 'outline'}
                  disabled={busyId === inspectedUser.profile.id}
                  onClick={() => {
                    const nextPause = !inspectedUser.control.is_paused;
                    setActionReason('');
                    setConfirmState({
                      title: `${nextPause ? 'Pause' : 'Resume'} Player #${inspectedUser.userCode}?`,
                      description: nextPause
                        ? 'Pausing blocks match joins and team changes while keeping account data safe.'
                        : 'Resumes normal match joining for this player.',
                      confirmLabel: nextPause ? 'Confirm Pause & Save' : 'Confirm Resume',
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
                  <PauseCircle className="h-3.5 w-3.5 text-amber-300" />
                  {inspectedUser.control.is_paused ? 'Resume Account' : 'Pause Account'}
                </Button>

                <Button
                  size="sm"
                  variant={inspectedUser.control.withdraw_paused ? 'secondary' : 'outline'}
                  disabled={busyId === inspectedUser.profile.id}
                  onClick={() => {
                    const nextWd = !inspectedUser.control.withdraw_paused;
                    setActionReason('');
                    setConfirmState({
                      title: `${nextWd ? 'Pause Withdrawals' : 'Resume Withdrawals'} for #${inspectedUser.userCode}?`,
                      description: nextWd
                        ? 'Player can still play matches, but INR/Token withdrawal requests are paused.'
                        : 'Allows player to request withdrawals again.',
                      confirmLabel: nextWd ? 'Confirm Withdraw Pause' : 'Confirm Resume Withdraw',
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
                  <Wallet className="h-3.5 w-3.5 text-amber-300" />
                  {inspectedUser.control.withdraw_paused ? 'Resume Withdraw' : 'Withdraw Pause'}
                </Button>

                <Button
                  size="sm"
                  variant={inspectedUser.control.is_frozen ? 'secondary' : 'destructive'}
                  disabled={busyId === inspectedUser.profile.id}
                  onClick={() => {
                    const nextFreeze = !inspectedUser.control.is_frozen;
                    setActionReason(freezeReason);
                    setConfirmState({
                      title: `${nextFreeze ? 'Freeze Account' : 'Unfreeze Account'} #${inspectedUser.userCode}?`,
                      description: nextFreeze
                        ? 'Freezes wallet top-ups, withdrawals, and match participation immediately.'
                        : 'Lifts account freeze and restores normal wallet access.',
                      confirmLabel: nextFreeze ? 'Confirm Freeze & Save' : 'Confirm Unfreeze',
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
                  <Snowflake className="h-3.5 w-3.5" />
                  {inspectedUser.control.is_frozen ? 'Unfreeze Account' : 'Account Freeze'}
                </Button>

                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busyId === inspectedUser.profile.id}
                  onClick={() => {
                    setActionReason('');
                    setConfirmState({
                      title: `Permanent Ban #${inspectedUser.userCode}?`,
                      description: 'This permanently bans @' + inspectedUser.profile.username + ' from all Squad War lobbies and wallet operations.',
                      confirmLabel: 'Confirm Permanent Ban',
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
                  <Ban className="h-3.5 w-3.5" /> Permanent Ban
                </Button>

                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === inspectedUser.profile.id}
                  onClick={() => {
                    setActionReason('');
                    setConfirmState({
                      title: `Restore All Restrictions for #${inspectedUser.userCode}?`,
                      description: 'Clears suspended status, account pause, withdrawal pause, and account freeze in one step.',
                      confirmLabel: 'Confirm Restore All',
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
                  <RotateCcw className="h-3.5 w-3.5 text-emerald-300" /> Restore All
                </Button>
              </div>

              <div className="pt-1">
                <Label className="text-xs text-slate-400">Freeze / Moderation Reason (optional)</Label>
                <Input
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  placeholder="e.g. Suspected duplicate UTR or unfair custom room play..."
                  className="mt-1"
                />
              </div>
            </div>

            {/* Notification Sender + Admin Reviews */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                  <BellRing className="h-4 w-4" /> Send Notification to Player #{inspectedUser.userCode}
                </p>
                <Input
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  placeholder="Notification title (e.g. Verification Update)"
                />
                <Textarea
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  placeholder="Write direct message / warning / reward notice..."
                  rows={3}
                />
                <Button
                  size="sm"
                  disabled={busyId === inspectedUser.profile.id}
                  onClick={() => {
                    if (notifTitle.trim().length < 2 || notifMessage.trim().length < 4) {
                      toast.error('Notification title and message are required.');
                      return;
                    }
                    setActionReason('');
                    setConfirmState({
                      title: `Send Notification to Player #${inspectedUser.userCode}?`,
                      description: `Title: "${notifTitle.trim()}" — This creates an in-app notification & triggers a Web Push alert.`,
                      confirmLabel: 'Confirm & Send Alert',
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
                  <BellRing className="h-3.5 w-3.5" /> Send In-App + Push Notification
                </Button>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <MessageSquarePlus className="h-4 w-4" /> Admin Profile Reviews &amp; Trust Rating
                </p>
                <div className="flex gap-2">
                  <select
                    value={riskRating}
                    onChange={(e) => setRiskRating(e.target.value)}
                    className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-amber-300"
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
                    placeholder="Write internal admin review note..."
                  />
                  <Button
                    size="sm"
                    disabled={busyId === inspectedUser.profile.id}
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
                    Save Review
                  </Button>
                </div>

                <div className="max-h-40 space-y-2 overflow-y-auto pr-1 text-xs">
                  {inspectedUser.control.admin_notes.length === 0 ? (
                    <p className="text-slate-500">No admin reviews recorded for this user yet.</p>
                  ) : (
                    inspectedUser.control.admin_notes.map((n) => (
                      <div key={n.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                        <div className="flex items-center justify-between text-[11px] text-amber-300">
                          <span>{n.rating ? `${n.rating}★ Trust` : 'Admin Note'}</span>
                          <span className="text-slate-500">{new Date(n.created_at).toLocaleString()}</span>
                        </div>
                        <p className="mt-1 text-slate-200">{n.note}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Joined Matches, Wins, Losses, Feedback & Reports History */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-cyan-300">
                  <Trophy className="h-4 w-4" /> Matches Joined ({inspectedUser.joinedMatches?.length ?? 0}) &bull;{' '}
                  <span className="text-emerald-300">{inspectedUser.stats?.matchesWon ?? 0}W</span> /{' '}
                  <span className="text-rose-300">{inspectedUser.stats?.matchesLost ?? 0}L</span>
                </p>
                {!inspectedUser.joinedMatches || inspectedUser.joinedMatches.length === 0 ? (
                  <p className="text-slate-500">This user has not joined any tournaments yet.</p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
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
                          Seat #{m.seatNumber ?? '?'} &bull; {m.mode.toUpperCase()} &bull; {m.map} &bull; Entry:{' '}
                          {m.entryPaid} {m.currency ?? 'Tokens'} &bull; IGN: {m.submittedIgn} ({m.submittedUid})
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-violet-300">
                  <MessageSquare className="h-4 w-4" /> Feedback &amp; Support Messages ({inspectedUser.stats?.feedbackCount ?? 0})
                </p>
                {!inspectedUser.feedbackThreads || inspectedUser.feedbackThreads.length === 0 ? (
                  <p className="text-slate-500">No support messages or feedback submitted by this user.</p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {inspectedUser.feedbackThreads.map((th) => (
                      <div key={th.id} className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{th.subject}</span>
                          <Badge variant="muted">{th.category} &bull; {th.status}</Badge>
                        </div>
                        {th.messages.slice(-3).map((msg) => (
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
            </div>

            {/* Player Reports (Against & Submitted) + Disputes + Recent Wallet Transactions */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-rose-300">
                  <Flag className="h-4 w-4" /> Player Reports ({inspectedUser.stats?.reportsAgainstCount ?? 0} Against /{' '}
                  {inspectedUser.stats?.reportsSubmittedCount ?? 0} Sent) &amp; Disputes ({inspectedUser.disputes.length})
                </p>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {inspectedUser.playerReports?.againstUser.map((rp) => (
                    <div key={rp.id} className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="danger">REPORTED BY @{rp.reporterUsername}</Badge>
                        <span className="text-slate-400">{new Date(rp.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="mt-1 font-semibold text-white">{rp.tournamentTitle} ({rp.reasonCategory})</p>
                      <p className="mt-0.5 text-slate-200">{rp.reasonDetail}</p>
                    </div>
                  ))}
                  {inspectedUser.playerReports?.submittedByUser.map((rp) => (
                    <div key={rp.id} className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-2.5">
                      <div className="flex items-center justify-between">
                        <Badge variant="warning">SENT AGAINST @{rp.reportedUsername}</Badge>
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
                          Dispute: {d.status}
                        </Badge>
                        <span className="text-slate-500">{new Date(d.created_at).toLocaleDateString()}</span>
                      </div>
                      <p className="mt-1 text-slate-200">{d.reason}</p>
                      {d.resolution && <p className="mt-1 text-cyan-300">Resolution: {d.resolution}</p>}
                    </div>
                  ))}
                  {(!inspectedUser.playerReports ||
                    (inspectedUser.playerReports.againstUser.length === 0 &&
                      inspectedUser.playerReports.submittedByUser.length === 0)) &&
                    inspectedUser.disputes.length === 0 && (
                      <p className="text-slate-500">No player reports or disputes associated with this player.</p>
                    )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs">
                <p className="flex items-center gap-2 font-bold uppercase tracking-wider text-emerald-300">
                  <Wallet className="h-4 w-4" /> Recent Wallet &amp; Withdrawal Activity
                </p>
                {inspectedUser.transactions.length === 0 && inspectedUser.withdrawals.length === 0 ? (
                  <p className="text-slate-500">No wallet transactions yet.</p>
                ) : (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {inspectedUser.transactions.slice(0, 8).map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between rounded bg-slate-950/70 px-2.5 py-1.5">
                        <span className="truncate text-slate-300">{tx.description}</span>
                        <span className={`font-mono font-bold ${tx.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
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
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-950/20 p-4">
                <div className="text-xs">
                  <p className="font-bold text-rose-300">Danger Zone — Permanent Account Deletion</p>
                  <p className="text-slate-400">
                    Removes auth login &amp; profile for #{inspectedUser.userCode} while recording an audit entry. Type DELETE to unlock.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="Type DELETE"
                    className="h-9 w-32 border-rose-500/40 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="destructive"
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

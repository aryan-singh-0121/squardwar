'use client';

/**
 * File: src/components/admin/staff-manager.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: StaffAdminManager.
 * APIs: /api/v1/admin/staff.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import type { StaffAdminAccount } from '@/types/database';

export function StaffAdminManager({ initialStaff }: { initialStaff: StaffAdminAccount[] }) {
  const router = useRouter();
  const [staffList, setStaffList] = useState<StaffAdminAccount[]>(initialStaff);
  const [username, setUsername] = useState('');
  const [fixedEmail, setFixedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [maxMatchesLimit, setMaxMatchesLimit] = useState('10');
  const [assignedTokensLimit, setAssignedTokensLimit] = useState('1000');
  const [showPass, setShowPass] = useState(false);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editMaxMatches, setEditMaxMatches] = useState('10');
  const [editAssignedTokens, setEditAssignedTokens] = useState('1000');
  const [savingId, setSavingId] = useState<string | null>(null);

  const portalUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/en/staff-admin`
      : 'https://squad-war-wheat.vercel.app/en/staff-admin';

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
    const arr = new Uint32Array(14);
    crypto.getRandomValues(arr);
    const out = Array.from(arr, (v) => chars[v % chars.length]).join('');
    setPassword(out);
    setShowPass(true);
  };

  const copyPortal = async (text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const normalizedEmail = fixedEmail.includes('@') ? fixedEmail.trim() : `${fixedEmail.trim()}@gmail.com`;
      const res = await fetch('/api/v1/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          fixed_email: normalizedEmail,
          password,
          max_matches_limit: Math.max(0, Number(maxMatchesLimit) || 0),
          assigned_tokens_limit: Math.max(0, Number(assignedTokensLimit) || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not create Staff Admin');
        return;
      }
      setStaffList((prev) => [data.staffAdmin, ...prev]);
      toast.success(`Staff Admin @${data.staffAdmin.username} created!`);
      setUsername('');
      setFixedEmail('');
      setPassword('');
      setMaxMatchesLimit('10');
      setAssignedTokensLimit('1000');
      router.refresh();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (staff: StaffAdminAccount) => {
    setSavingId(staff.id);
    try {
      const res = await fetch('/api/v1/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: staff.id, is_active: !staff.is_active }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Update failed');
        return;
      }
      setStaffList((prev) =>
        prev.map((item) => (item.id === staff.id ? { ...item, ...data.staffAdmin } : item))
      );
      toast.success(data.staffAdmin.is_active ? 'Staff Admin activated' : 'Staff Admin disabled');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveEdit = async (staff: StaffAdminAccount) => {
    setSavingId(staff.id);
    try {
      const res = await fetch('/api/v1/admin/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: staff.id,
          fixed_email: editEmail.trim() || staff.fixed_email,
          password: editPassword.trim() || '',
          max_matches_limit: Math.max(0, Number(editMaxMatches) || 0),
          assigned_tokens_limit: Math.max(0, Number(editAssignedTokens) || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Update failed');
        return;
      }
      setStaffList((prev) =>
        prev.map((item) => (item.id === staff.id ? { ...item, ...data.staffAdmin } : item))
      );
      setEditingId(null);
      setEditPassword('');
      toast.success(`Updated @${staff.username}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (staff: StaffAdminAccount) => {
    if (!window.confirm(`Delete Staff Admin "${staff.username}" permanently?`)) return;
    setSavingId(staff.id);
    try {
      const res = await fetch('/api/v1/admin/staff', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: staff.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Delete failed');
        return;
      }
      setStaffList((prev) => prev.filter((item) => item.id !== staff.id));
      toast.success(`Deleted Staff Admin @${staff.username}`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">Staff Admins</h1>
          <p className="text-xs text-slate-400">Fixed Gmail, match quota, and token limit per sub-admin.</p>
        </div>

        <Button variant="outline" size="sm" onClick={() => copyPortal(portalUrl, 'Staff Login URL')}>
          <Copy className="h-3.5 w-3.5" /> Copy /staff-admin URL
        </Button>
      </div>

      {/* Create Staff Form — Minimal + Match & Token Quotas */}
      <Card className="border-amber-400/35">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg text-white">
            <Plus className="h-4 w-4 text-amber-400" />
            Create Staff Admin
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="staff-username" className="flex items-center gap-1.5 text-xs">
                <UserCheck className="h-3.5 w-3.5 text-cyan-400" /> Username *
              </Label>
              <Input
                id="staff-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, '_'))}
                placeholder="match_host_1"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="staff-email" className="flex items-center gap-1.5 text-xs">
                <Mail className="h-3.5 w-3.5 text-amber-400" /> Fixed Gmail *
              </Label>
              <Input
                id="staff-email"
                type="email"
                value={fixedEmail}
                onChange={(e) => setFixedEmail(e.target.value)}
                placeholder="staff@gmail.com"
                required
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="staff-pass" className="flex items-center gap-1.5 text-xs">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" /> Password *
                </Label>
                <button
                  type="button"
                  onClick={generatePassword}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                >
                  <RefreshCw className="h-3 w-3" /> Generate
                </button>
              </div>
              <div className="relative">
                <Input
                  id="staff-pass"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars"
                  minLength={8}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-2.5 cursor-pointer text-slate-400 hover:text-white"
                  aria-label="Toggle password"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="staff-max-matches" className="text-xs">
                Fixed Match Limit *
              </Label>
              <Input
                id="staff-max-matches"
                type="number"
                min={0}
                max={10000}
                value={maxMatchesLimit}
                onChange={(e) => setMaxMatchesLimit(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="staff-assigned-tokens" className="text-xs">
                Assigned Tokens Limit *
              </Label>
              <Input
                id="staff-assigned-tokens"
                type="number"
                min={0}
                max={100000}
                value={assignedTokensLimit}
                onChange={(e) => setAssignedTokensLimit(e.target.value)}
                required
              />
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <Button type="submit" disabled={creating} className="w-full sm:w-auto">
                <UserCog className="h-4 w-4" />
                {creating ? 'Creating...' : 'Create Staff'}
              </Button>
              {username && fixedEmail && password && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    copyPortal(
                      `Portal: ${portalUrl}\nUsername: ${username}\nGmail: ${fixedEmail}\nPassword: ${password}\nMatches Limit: ${maxMatchesLimit}\nTokens Limit: ${assignedTokensLimit}`,
                      'Staff Credentials'
                    )
                  }
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Existing Staff List */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg text-white">Staff Accounts ({staffList.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {staffList.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-400">
              No Staff Admins created yet.
            </p>
          ) : (
            staffList.map((staff) => {
              const isEditing = editingId === staff.id;
              const busy = savingId === staff.id;
              const maxMatches = staff.max_matches_limit ?? 10;
              const matchesUsed = staff.matches_created_count ?? 0;
              const assignedTokens = staff.assigned_tokens_limit ?? 1000;
              const tokensUsed = staff.tokens_used_count ?? 0;

              return (
                <div
                  key={staff.id}
                  className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/75 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-base font-bold text-white">@{staff.username}</span>
                        <Badge variant={staff.is_active ? 'success' : 'danger'}>
                          {staff.is_active ? 'Active' : 'Disabled'}
                        </Badge>
                        <Badge variant="default" className="font-mono text-[11px]">
                          Matches: {matchesUsed}/{maxMatches}
                        </Badge>
                        <Badge variant="warning" className="font-mono text-[11px]">
                          Tokens: {tokensUsed}/{assignedTokens}
                        </Badge>
                      </div>
                      <p className="font-mono text-xs text-amber-300">{staff.fixed_email}</p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 whitespace-nowrap"
                        disabled={busy}
                        onClick={() => handleToggleActive(staff)}
                      >
                        {staff.is_active ? (
                          <>
                            <UserX className="h-3.5 w-3.5 text-amber-400" /> Disable
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Enable
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-8 whitespace-nowrap"
                        disabled={busy}
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                          } else {
                            setEditingId(staff.id);
                            setEditEmail(staff.fixed_email);
                            setEditPassword('');
                            setEditMaxMatches(String(maxMatches));
                            setEditAssignedTokens(String(assignedTokens));
                          }
                        }}
                      >
                        {isEditing ? 'Cancel' : 'Edit'}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-8"
                        disabled={busy}
                        onClick={() => handleDelete(staff)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="grid gap-2.5 border-t border-slate-800 pt-3 sm:grid-cols-2 lg:grid-cols-5">
                      <Input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="Fixed Gmail"
                      />
                      <Input
                        type="password"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="New password (optional)"
                      />
                      <Input
                        type="number"
                        min={0}
                        max={10000}
                        value={editMaxMatches}
                        onChange={(e) => setEditMaxMatches(e.target.value)}
                        placeholder="Max Matches"
                      />
                      <Input
                        type="number"
                        min={0}
                        max={100000}
                        value={editAssignedTokens}
                        onChange={(e) => setEditAssignedTokens(e.target.value)}
                        placeholder="Assigned Tokens"
                      />
                      <Button disabled={busy} onClick={() => handleSaveEdit(staff)}>
                        {busy ? 'Saving...' : 'Save'}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}

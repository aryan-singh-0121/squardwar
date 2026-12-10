'use client';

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
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  const [displayName, setDisplayName] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editPassword, setEditPassword] = useState('');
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
          display_name: displayName.trim() || null,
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
      setDisplayName('');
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
      setStaffList((prev) => prev.map((item) => (item.id === staff.id ? data.staffAdmin : item)));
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
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Update failed');
        return;
      }
      setStaffList((prev) => prev.map((item) => (item.id === staff.id ? data.staffAdmin : item)));
      setEditingId(null);
      setEditPassword('');
      toast.success(`Updated credentials for @${staff.username}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (staff: StaffAdminAccount) => {
    if (!window.confirm(`Delete Staff Admin "${staff.username}" (${staff.fixed_email}) permanently?`)) return;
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Badge variant="warning" className="mb-2">
            <ShieldCheck className="h-3.5 w-3.5" /> FATHER ADMIN ONLY
          </Badge>
          <h1 className="font-display text-3xl font-bold text-white">Staff Admin Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Create scoped Sub-Admin accounts with a fixed Gmail &amp; password. Staff Admins can ONLY manage tournaments, rooms, registrations review, match results, and disputes.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={() => copyPortal(portalUrl, 'Staff Login URL')}>
          <Copy className="h-3.5 w-3.5" /> Copy /staff-admin URL
        </Button>
      </div>

      {/* Scope Callout */}
      <Card className="border-cyan-500/30 bg-slate-950/75">
        <CardContent className="grid gap-4 p-4 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <p className="font-semibold text-emerald-300">Allowed for Staff Admins</p>
            <p className="text-slate-300">
              Tournaments (Create/Edit), Matches &amp; Room ID/Password/Seat UIDs, Registration Review, Results &amp; Scoring, Disputes Review, Match Media.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-rose-300">Strictly Blocked for Staff Admins</p>
            <p className="text-slate-400">
              Tokens &amp; Withdrawals, UPI Payments, User Freeze/Delete/Roles, Staff Account Creation, Maintenance Mode &amp; CMS, Push Alerts, Audit Logs.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Create Staff Form */}
      <Card className="border-amber-400/35">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl text-white">
            <Plus className="h-5 w-5 text-amber-400" />
            Create New Staff Admin Account
          </CardTitle>
          <CardDescription>
            Staff must log in at <code className="text-cyan-300">/en/staff-admin</code> using these exact credentials + Cloudflare Turnstile + CAPTCHA.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="staff-username" className="flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-cyan-400" /> Staff Username *
              </Label>
              <Input
                id="staff-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s+/g, '_'))}
                placeholder="e.g. match_host_1"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="staff-email" className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-amber-400" /> Fixed Gmail Address *
              </Label>
              <Input
                id="staff-email"
                type="email"
                value={fixedEmail}
                onChange={(e) => setFixedEmail(e.target.value)}
                placeholder="staffmember@gmail.com"
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="staff-pass" className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-400" /> Password (min 8 chars) *
                </Label>
                <button
                  type="button"
                  onClick={generatePassword}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                >
                  <RefreshCw className="h-3 w-3" /> Generate Strong
                </button>
              </div>
              <div className="relative">
                <Input
                  id="staff-pass"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={8}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Toggle password"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="staff-label">Staff Role / Shift Note (Optional)</Label>
              <Input
                id="staff-label"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Evening CS Room Manager"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <Button type="submit" disabled={creating}>
                <UserCog className="h-4 w-4" />
                {creating ? 'Creating Staff Account...' : 'Create Staff Admin'}
              </Button>
              {username && fixedEmail && password && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    copyPortal(
                      `Squad War Staff Admin Portal: ${portalUrl}\nUsername: ${username}\nFixed Gmail: ${fixedEmail}\nPassword: ${password}`,
                      'Staff Login Bundle'
                    )
                  }
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Credentials
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Existing Staff List */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl text-white">Active &amp; Disabled Staff Admins ({staffList.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {staffList.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-400">
              No Staff Admin accounts created yet. Create your first Staff Admin above to delegate match hosting safely.
            </p>
          ) : (
            staffList.map((staff) => {
              const isEditing = editingId === staff.id;
              const busy = savingId === staff.id;
              return (
                <div
                  key={staff.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-lg font-bold text-white">@{staff.username}</span>
                        <Badge variant={staff.is_active ? 'success' : 'danger'}>
                          {staff.is_active ? 'Active' : 'Disabled'}
                        </Badge>
                        {staff.display_name && <Badge variant="default">{staff.display_name}</Badge>}
                      </div>
                      <p className="font-mono text-xs text-amber-300">
                        Fixed Gmail: {staff.fixed_email}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Created by {staff.created_by} • Last Login:{' '}
                        {staff.last_login_at ? new Date(staff.last_login_at).toLocaleString() : 'Never'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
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
                        disabled={busy}
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                          } else {
                            setEditingId(staff.id);
                            setEditEmail(staff.fixed_email);
                            setEditPassword('');
                          }
                        }}
                      >
                        {isEditing ? 'Cancel Edit' : 'Edit Gmail / Pass'}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => handleDelete(staff)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="grid gap-3 border-t border-slate-800 pt-3 sm:grid-cols-3">
                      <Input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="Updated fixed Gmail"
                      />
                      <Input
                        type="password"
                        value={editPassword}
                        onChange={(e) => setEditPassword(e.target.value)}
                        placeholder="New password (leave empty to keep)"
                      />
                      <Button disabled={busy} onClick={() => handleSaveEdit(staff)}>
                        {busy ? 'Saving...' : 'Save Changes'}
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

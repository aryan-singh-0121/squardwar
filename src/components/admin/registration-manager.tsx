'use client';

/**
 * File: src/components/admin/registration-manager.tsx
 * Kya Kam Hai (Job): Admin Console component (registration-manager) managing tournament/match/player/finance operations.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: AdminRegistrationManager.
 * Endpoints: /api/v1/registrations, /api/v1/payments/email-verify, /api/v1/admin/registrations/export | Buckets: payment-proofs.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Download,
  Search,
  Check,
  X,
  Eye,
  MailCheck,
  ShieldCheck,
  Bot,
  Gamepad2,
  Sparkles,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface AdminRegRow {
  id: string;
  status: string;
  submitted_at: string;
  rejection_reason: string | null;
  payment_status?: string;
  payment_amount?: number;
  payment_reference?: string | null;
  payment_proof_path?: string | null;
  submitted_ff_ign?: string | null;
  submitted_ff_uid?: string | null;
  payment_email_verified?: boolean;
  bot_check_status?: 'pending' | 'verified_real' | 'flagged_bot';
  tournaments: { title_en: string } | null;
  teams: {
    id: string;
    team_name: string;
    team_tag: string;
    team_members: Array<{
      id: string;
      role: string;
      freefire_uid_snapshot: string;
      game_nickname_snapshot: string;
      profiles?: { created_at: string } | null;
    }>;
  } | null;
}

interface EmailLogRow {
  id: string;
  sender_email: string;
  subject: string;
  parsed_amount: number | null;
  parsed_utr: string | null;
  match_status: string;
  created_at: string;
}

export function AdminRegistrationManager({
  registrations,
  emailLogs = [],
}: {
  registrations: AdminRegRow[];
  emailLogs?: EmailLogRow[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [emailSender, setEmailSender] = useState('alerts@upi-bank.in');
  const [emailSubject, setEmailSubject] = useState('UPI Payment Received Alert');
  const [emailBodyText, setEmailBodyText] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [showEmailScanner, setShowEmailScanner] = useState(false);

  const filtered = registrations.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (r.teams?.team_name ?? '').toLowerCase().includes(q) ||
      (r.tournaments?.title_en ?? '').toLowerCase().includes(q) ||
      (r.payment_reference ?? '').toLowerCase().includes(q) ||
      (r.submitted_ff_ign ?? '').toLowerCase().includes(q) ||
      (r.submitted_ff_uid ?? '').toLowerCase().includes(q)
    );
  });

  const viewPaymentProof = async (path: string) => {
    const supabase = createBrowserSupabaseClient();
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 120);
    if (error || !data?.signedUrl) {
      toast.error(error?.message ?? 'Could not open payment proof');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const updateRegistration = async (
    registrationId: string,
    payload: {
      status?: 'approved' | 'rejected' | 'cancelled';
      botCheckStatus?: 'pending' | 'verified_real' | 'flagged_bot';
    }
  ) => {
    let rejectionReason: string | undefined;
    if (payload.status === 'rejected') {
      rejectionReason =
        window.prompt('Enter rejection reason (e.g. Invalid payment / Bot UID detected):') ??
        'Rejected by admin';
    }
    setBusyId(registrationId);
    try {
      const res = await fetch('/api/v1/registrations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationId,
          status: payload.status,
          botCheckStatus: payload.botCheckStatus,
          rejectionReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Action failed');
      else {
        toast.success(
          payload.status === 'approved'
            ? 'Player verified, payment approved & Match Tickets issued!'
            : payload.botCheckStatus
              ? `Player bot-check marked: ${payload.botCheckStatus.replace('_', ' ')}`
              : `Registration ${payload.status}`
        );
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const runEmailPaymentReader = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailBusy(true);
    try {
      const res = await fetch('/api/v1/payments/email-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderEmail: emailSender,
          subject: emailSubject,
          bodyText: emailBodyText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Email payment parse failed');
        return;
      }
      if (data.matched) {
        toast.success(
          `Auto-confirmed ${data.teamName} (${data.ffIgn || 'Player'})! Match Ticket issued.`
        );
        setEmailBodyText('');
        router.refresh();
      } else {
        toast.warning(data.message || 'Parsed email alert, but no single pending registration matched.');
        router.refresh();
      }
    } finally {
      setEmailBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Registrations & Anti-Bot Free Fire ID Verification List First */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-lg">Registrations &amp; UID Check ({filtered.length})</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56 sm:w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search IGN, UID, team, UTR..."
                className="h-9 pl-9 text-xs"
              />
            </div>
            <Button
              type="button"
              variant={showEmailScanner ? 'secondary' : 'outline'}
              size="sm"
              className="h-9 whitespace-nowrap"
              onClick={() => setShowEmailScanner((v) => !v)}
            >
              <MailCheck className="h-4 w-4 text-cyan-300" />
              <span>{showEmailScanner ? 'Hide Email Reader' : 'Email Auto-Verify'}</span>
            </Button>
            <Button variant="outline" size="sm" className="h-9 whitespace-nowrap" asChild>
              <a href="/api/v1/admin/registrations/export" download>
                <Download className="h-4 w-4" />
                <span>Export CSV</span>
              </a>
            </Button>
          </div>
        </CardHeader>

        {showEmailScanner && (
          <div className="border-b border-slate-800/80 bg-slate-950/75 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                <MailCheck className="h-4 w-4" /> Email Payment Auto-Verify
              </p>
              {emailLogs.length > 0 && (
                <Badge variant="muted">{emailLogs.length} Recent Scan(s)</Badge>
              )}
            </div>
            <form onSubmit={runEmailPaymentReader} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Sender Email</Label>
                  <Input value={emailSender} onChange={(e) => setEmailSender(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Subject</Label>
                  <Input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <Label>UPI Alert Text</Label>
                <Textarea
                  rows={2}
                  value={emailBodyText}
                  onChange={(e) => setEmailBodyText(e.target.value)}
                  required
                  placeholder="Paste bank / UPI alert SMS or email text with UTR..."
                />
              </div>
              <Button type="submit" size="sm" disabled={emailBusy || emailBodyText.trim().length < 8}>
                <Sparkles className="h-4 w-4" />
                <span>{emailBusy ? 'Checking...' : 'Verify Payment'}</span>
              </Button>
            </form>

            {emailLogs.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-800 pt-3 text-xs">
                <p className="font-mono font-bold uppercase text-slate-400">Recent Scans</p>
                {emailLogs.slice(0, 5).map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/75 px-3 py-1.5"
                  >
                    <span className="text-slate-300">
                      ₹{log.parsed_amount ?? '?'} &bull; UTR: <code className="text-cyan-300">{log.parsed_utr ?? 'N/A'}</code>
                    </span>
                    <Badge variant={log.match_status === 'matched' ? 'success' : 'muted'}>
                      {log.match_status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <CardContent className="space-y-4 pt-4">
          {filtered.map((reg) => {
            const ffIgn = reg.submitted_ff_ign || reg.teams?.team_members?.[0]?.game_nickname_snapshot;
            const ffUid = reg.submitted_ff_uid || reg.teams?.team_members?.[0]?.freefire_uid_snapshot;
            const botStatus = reg.bot_check_status ?? 'pending';

            return (
              <div key={reg.id} className="ax-ff-frame space-y-3 rounded-xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-white">
                        {reg.teams?.team_name} {reg.teams?.team_tag ? `[${reg.teams.team_tag}]` : ''}
                      </p>
                      {reg.payment_email_verified && (
                        <Badge variant="success">
                          <MailCheck className="mr-1 h-3 w-3" /> Email Verified
                        </Badge>
                      )}
                      <Badge
                        variant={
                          botStatus === 'verified_real'
                            ? 'success'
                            : botStatus === 'flagged_bot'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {botStatus === 'verified_real'
                          ? 'Real Player Verified'
                          : botStatus === 'flagged_bot'
                            ? 'Flagged Bot'
                            : 'Needs UID Check'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-400">{reg.tournaments?.title_en}</p>
                    <p className="flex flex-wrap items-center gap-3 text-xs text-slate-200">
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Gamepad2 className="h-3.5 w-3.5" />
                        FF IGN: <strong>{ffIgn || 'N/A'}</strong>
                      </span>
                      <span className="font-mono text-cyan-300">
                        UID / ID Code: <strong>{ffUid || 'N/A'}</strong>
                      </span>
                    </p>
                    {(reg.payment_amount ?? 0) > 0 && (
                      <p className="font-mono text-xs text-amber-300">
                        Entry Fee: ₹{reg.payment_amount} &bull; UTR/Ref: {reg.payment_reference || 'N/A'} &bull; Payment:{' '}
                        {reg.payment_status}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {reg.payment_proof_path && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => viewPaymentProof(reg.payment_proof_path!)}
                      >
                        <Eye className="h-3.5 w-3.5" /> Proof
                      </Button>
                    )}
                    <Badge variant={reg.status === 'approved' ? 'success' : reg.status === 'rejected' ? 'danger' : 'default'}>
                      {reg.status}
                    </Badge>
                  </div>
                </div>

                {/* Cleanly Grouped Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {botStatus !== 'verified_real' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 whitespace-nowrap"
                        disabled={busyId === reg.id}
                        onClick={() => updateRegistration(reg.id, { botCheckStatus: 'verified_real' })}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Verify Real
                      </Button>
                    )}
                    {botStatus !== 'flagged_bot' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 whitespace-nowrap"
                        disabled={busyId === reg.id}
                        onClick={() => updateRegistration(reg.id, { botCheckStatus: 'flagged_bot' })}
                      >
                        <Bot className="h-3.5 w-3.5 text-rose-400" /> Flag Bot
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {reg.status !== 'approved' && (
                      <Button
                        size="sm"
                        className="h-8 whitespace-nowrap"
                        disabled={busyId === reg.id}
                        onClick={() => updateRegistration(reg.id, { status: 'approved', botCheckStatus: 'verified_real' })}
                      >
                        <Check className="h-3.5 w-3.5" /> Approve &amp; Issue Ticket
                      </Button>
                    )}
                    {reg.status !== 'rejected' && (
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-8 whitespace-nowrap"
                        disabled={busyId === reg.id}
                        onClick={() => updateRegistration(reg.id, { status: 'rejected' })}
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    )}
                  </div>
                </div>

                {(reg.teams?.team_members ?? []).length > 0 && (
                  <div className="grid gap-2 border-t border-slate-800/60 pt-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {(reg.teams?.team_members ?? []).map((m) => (
                      <div key={m.id} className="rounded-lg border border-slate-800/80 bg-slate-900/70 px-2.5 py-1.5 text-xs">
                        <p className="font-semibold text-slate-200">{m.game_nickname_snapshot}</p>
                        <p className="font-mono text-cyan-300">UID: {m.freefire_uid_snapshot}</p>
                        {m.profiles?.created_at && (
                          <p className="text-[10px] text-slate-400">
                            Joined: {new Date(m.profiles.created_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

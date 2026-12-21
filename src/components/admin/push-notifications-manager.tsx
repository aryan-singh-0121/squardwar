'use client';

/**
 * File: src/components/admin/push-notifications-manager.tsx
 * Kya Kam Hai (Job): Admin Console component (push-notifications-manager) managing tournament/match/player/finance operations.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Automated match reminders & Web Push delivery.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: PushNotificationsManager.
 * Endpoints: /api/v1/admin/notifications/push, /api/v1/cron/match-reminders.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { BellRing, Send, Clock, Sparkles, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import type { Tournament } from '@/types/database';

const REMINDER_TEMPLATES = [
  {
    label: '1-Hour Lobby Countdown',
    titleEn: 'Match Starts in 1 Hour!',
    titleHi: 'मैच 1 घंटे में शुरू होगा!',
    messageEn: 'Check your VIP Match Ticket now! Room ID & Password release soon. Stay online in Free Fire.',
    messageHi: 'अभी अपना VIP मैच टिकट देखें! रूम आईडी और पासवर्ड जल्द ही जारी होंगे।',
  },
  {
    label: '20-Min Check-In Alert',
    titleEn: '20 Minutes Left — Lobby Opening!',
    titleHi: 'केवल 20 मिनट शेष — लॉबी खुल रही है!',
    messageEn: 'Enter the custom room within 15 minutes once Room ID unlocks inside Match Tickets.',
    messageHi: 'मैच टिकट में रूम आईडी अनलॉक होते ही 15 मिनट के भीतर जुड़ें।',
  },
  {
    label: 'Room Credentials Live',
    titleEn: 'Custom Room ID & Password LIVE!',
    titleHi: 'कस्टम रूम आईडी और पासवर्ड लाइव हैं!',
    messageEn: 'Open Dashboard -> Match Tickets right now to copy your Room ID and Password.',
    messageHi: 'अपनी रूम आईडी और पासवर्ड कॉपी करने के लिए तुरंत डैशबोर्ड -> मैच टिकट खोलें।',
  },
  {
    label: 'Refer & Earn 5% AR Promo',
    titleEn: 'Invite Friends & Earn 5% AR Tokens!',
    titleHi: 'दोस्तों को बुलाएं और 5% AR टोकन पाएं!',
    messageEn: 'Share your Squad War invite link! When new friends register from your link and add money, you earn 5% AR Tokens on their 1st deposit.',
    messageHi: 'अपना Squad War रेफरल लिंक साझा करें! लिंक से बने नए खाते के पहले Add Money पर 5% AR टोकन कमाएं।',
  },
];

export function PushNotificationsManager({
  tournaments,
  players,
}: {
  tournaments: Array<Pick<Tournament, 'id' | 'title_en'>>;
  players: Array<{ id: string; username: string; game_nickname: string | null }>;
}) {
  const [targetScope, setTargetScope] = useState<'all' | 'tournament' | 'player'>('all');
  const [targetTournamentId, setTargetTournamentId] = useState(tournaments[0]?.id ?? '');
  const [targetUserId, setTargetUserId] = useState(players[0]?.id ?? '');
  const [titleEn, setTitleEn] = useState('');
  const [titleHi, setTitleHi] = useState('');
  const [messageEn, setMessageEn] = useState('');
  const [messageHi, setMessageHi] = useState('');
  const [url, setUrl] = useState('/en/dashboard/tickets');
  const [busy, setBusy] = useState(false);

  const applyTemplate = (tpl: (typeof REMINDER_TEMPLATES)[number]) => {
    setTitleEn(tpl.titleEn);
    setTitleHi(tpl.titleHi);
    setMessageEn(tpl.messageEn);
    setMessageHi(tpl.messageHi);
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/notifications/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'broadcast',
          targetScope,
          targetTournamentId: targetScope === 'tournament' ? targetTournamentId : undefined,
          targetUserId: targetScope === 'player' ? targetUserId : undefined,
          titleEn,
          titleHi: titleHi || titleEn,
          messageEn,
          messageHi: messageHi || messageEn,
          url,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not dispatch notification');
        return;
      }
      toast.success(
        `Sent in-app alert to ${data.notifiedUsers} player(s) (Web Push sent: ${data.push?.sent ?? 0}).`
      );
      setTitleEn('');
      setTitleHi('');
      setMessageEn('');
      setMessageHi('');
    } finally {
      setBusy(false);
    }
  };

  const triggerMatchReminderSweep = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/cron/match-reminders', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Reminder check failed');
      else toast.success(`Match reminder sweep complete! Alerts sent: ${data.sent ?? 0}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="ax-ff-frame ax-ff-ember-glow">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-2xl">
              <BellRing className="h-6 w-6 text-amber-400" />
              <span className="ax-booyah-text uppercase">Admin Push &amp; Reminder Broadcast Center</span>
            </CardTitle>
            <CardDescription className="text-slate-300">
              Send instant Web Push alerts + In-App Notifications to all active users, a specific tournament lobby, or an individual player.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" disabled={busy} onClick={triggerMatchReminderSweep}>
            <Clock className="h-4 w-4 text-cyan-400" /> Run 1h / 20m Match Reminders Now
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-amber-300">
              <Sparkles className="h-3.5 w-3.5" /> Quick Reminder Presets
            </p>
            <div className="flex flex-wrap gap-2">
              {REMINDER_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl.label}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => applyTemplate(tpl)}
                >
                  {tpl.label}
                </Button>
              ))}
            </div>
          </div>

          <form onSubmit={handleBroadcast} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>
                  <Users className="mr-1 inline h-3.5 w-3.5" /> Target Audience
                </Label>
                <select
                  value={targetScope}
                  onChange={(e) => setTargetScope(e.target.value as typeof targetScope)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  <option value="all">All Active Users</option>
                  <option value="tournament">Tournament Participants</option>
                  <option value="player">Specific Player</option>
                </select>
              </div>

              {targetScope === 'tournament' && (
                <div className="space-y-1.5">
                  <Label>Select Tournament</Label>
                  <select
                    value={targetTournamentId}
                    onChange={(e) => setTargetTournamentId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    {tournaments.map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {tr.title_en}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {targetScope === 'player' && (
                <div className="space-y-1.5">
                  <Label>Select Player</Label>
                  <select
                    value={targetUserId}
                    onChange={(e) => setTargetUserId(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.game_nickname || p.username} (@{p.username})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label>Click Destination Path</Label>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/en/dashboard/tickets" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Notification Title (English) *</Label>
                <Input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} required placeholder="Match starts in 20 minutes!" />
              </div>
              <div className="space-y-1.5">
                <Label>Notification Title (Hindi - Optional)</Label>
                <Input value={titleHi} onChange={(e) => setTitleHi(e.target.value)} placeholder="मैच 20 मिनट में शुरू होगा!" />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Message Body (English) *</Label>
                <Textarea rows={3} value={messageEn} onChange={(e) => setMessageEn(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Message Body (Hindi - Optional)</Label>
                <Textarea rows={3} value={messageHi} onChange={(e) => setMessageHi(e.target.value)} />
              </div>
            </div>

            <Button type="submit" disabled={busy} className="ax-ff-btn-gold border-0 px-6">
              <Send className="h-4 w-4" />
              <span>{busy ? 'Sending Push...' : 'Send Notification & Web Push Now'}</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

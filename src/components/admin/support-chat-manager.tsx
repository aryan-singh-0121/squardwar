'use client';

/**
 * File: src/components/admin/support-chat-manager.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: AdminSupportChatManager.
 * APIs: /api/v1/support/chat.
 * Client Component ('use client') | Hooks: useState.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { MessageSquare, Send, CheckCircle2, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface AdminConv {
  id: string;
  user_id: string;
  subject: string;
  category: string;
  status: string;
  last_message_at: string;
  profiles: { username: string; game_nickname: string | null; freefire_uid: string | null } | null;
}

interface AdminChatMsg {
  id: string;
  conversation_id: string;
  sender_role: 'player' | 'admin';
  body: string;
  created_at: string;
}

export function AdminSupportChatManager({
  initialConversations,
  initialMessages,
}: {
  initialConversations: AdminConv[];
  initialMessages: AdminChatMsg[];
}) {
  const [conversations, setConversations] = useState<AdminConv[]>(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(initialConversations[0]?.id ?? null);
  const [messages, setMessages] = useState<AdminChatMsg[]>(initialMessages);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const activeConv = conversations.find((c) => c.id === activeId) ?? null;

  const refreshInbox = async (targetConvId?: string) => {
    const q = targetConvId ? `&conversationId=${encodeURIComponent(targetConvId)}` : '';
    const res = await fetch(`/api/v1/support/chat?scope=admin${q}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setConversations(data.conversations ?? []);
    setMessages(data.messages ?? []);
  };

  const sendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !reply.trim()) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asAdmin: true,
          conversationId: activeId,
          body: reply.trim(),
          status: 'replied',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not send reply');
        return;
      }
      setReply('');
      await refreshInbox(activeId);
      toast.success('Reply sent + player notified via Web Push!');
    } finally {
      setBusy(false);
    }
  };

  const markResolved = async () => {
    if (!activeId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/support/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: activeId, status: 'resolved' }),
      });
      if (res.ok) {
        await refreshInbox(activeId);
        toast.success('Support thread marked resolved');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <Card className="lg:col-span-4">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquare className="h-5 w-5 text-amber-400" />
              <span>Player Chats ({conversations.length})</span>
            </CardTitle>
            <Button size="sm" variant="ghost" onClick={() => refreshInbox(activeId || undefined)}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
          <CardDescription>Respond to live player issues.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-400">No player support chats yet.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveId(c.id);
                  refreshInbox(c.id);
                }}
                className={`w-full cursor-pointer rounded-xl border p-3 text-left text-xs transition ${
                  activeId === c.id
                    ? 'border-amber-400/60 bg-amber-400/10 text-white'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{c.subject}</span>
                  <Badge variant={c.status === 'resolved' ? 'success' : c.status === 'replied' ? 'warning' : 'danger'}>
                    {c.status}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-cyan-300">
                  @{c.profiles?.username ?? 'player'} {c.profiles?.freefire_uid ? `• UID ${c.profiles.freefire_uid}` : ''}
                </p>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-8">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <CardTitle className="text-lg">
              {activeConv ? activeConv.subject : 'Select a Player Support Thread'}
            </CardTitle>
            {activeConv && (
              <CardDescription>
                Player: @{activeConv.profiles?.username ?? 'player'} ({activeConv.profiles?.game_nickname || 'No IGN'}) &bull; Category: {activeConv.category}
              </CardDescription>
            )}
          </div>
          {activeConv && activeConv.status !== 'resolved' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={markResolved}>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Resolve
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          {activeConv ? (
            <>
              <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 p-4">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.sender_role === 'admin' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        m.sender_role === 'admin'
                          ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-100'
                          : 'border border-slate-700 bg-slate-900 text-slate-100'
                      }`}
                    >
                      <p className="mb-0.5 font-mono text-[10px] font-bold uppercase opacity-75">
                        {m.sender_role === 'admin' ? 'Admin Support' : `@${activeConv.profiles?.username ?? 'player'}`}
                      </p>
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={sendAdminReply} className="flex gap-2">
                <Input
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  required
                  placeholder="Write your reply (automatically pushes alert to player)..."
                  className="flex-1"
                />
                <Button type="submit" disabled={busy}>
                  <Send className="h-4 w-4" /> Reply
                </Button>
              </form>
            </>
          ) : (
            <p className="py-12 text-center text-sm text-slate-400">Select a conversation on the left to reply.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

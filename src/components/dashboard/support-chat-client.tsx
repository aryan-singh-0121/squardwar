'use client';

/**
 * File: src/components/dashboard/support-chat-client.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (support-chat-client) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: @/components/ui/card, @/components/ui/input, @/components/ui/label.
 * Additional Controls: @/components/ui/button, @/components/ui/badge.
 * Exports: SupportChatClient.
 * Endpoints: /api/v1/support/chat.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { MessageSquare, Send, ShieldCheck, RefreshCw, Plus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ChatConversation {
  id: string;
  subject: string;
  category: string;
  status: string;
  last_message_at: string;
}

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_role: 'player' | 'admin';
  body: string;
  created_at: string;
}

export function SupportChatClient({
  initialConversations,
  initialMessages,
}: {
  initialConversations: ChatConversation[];
  initialMessages: ChatMessage[];
}) {
  const [conversations, setConversations] = useState<ChatConversation[]>(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(initialConversations[0]?.id ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'general' | 'payment' | 'withdrawal' | 'room_id' | 'report'>('general');
  const [replyBody, setReplyBody] = useState('');
  const [creatingNew, setCreatingNew] = useState(initialConversations.length === 0);
  const [busy, setBusy] = useState(false);

  const loadThread = async (conversationId?: string) => {
    const q = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : '';
    const res = await fetch(`/api/v1/support/chat${q}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setConversations(data.conversations ?? []);
    setMessages(data.messages ?? []);
    if (!conversationId && data.conversations?.[0]?.id) {
      setActiveId(data.conversations[0].id);
    }
  };

  useEffect(() => {
    if (!activeId) return;
    const poll = setInterval(() => {
      loadThread(activeId).catch(() => {});
    }, 10000);
    return () => clearInterval(poll);
  }, [activeId]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyBody.trim()) return;
    setBusy(true);
    try {
      const payload = creatingNew || !activeId
        ? { subject: subject.trim() || 'Player Support', category, body: replyBody.trim() }
        : { conversationId: activeId, body: replyBody.trim() };

      const res = await fetch('/api/v1/support/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not send message');
        return;
      }
      setReplyBody('');
      setCreatingNew(false);
      const nextId = data.conversationId || activeId;
      if (nextId) {
        setActiveId(nextId);
        await loadThread(nextId);
      }
      toast.success('Message sent to Squad War Admin Support!');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <Card className="ax-ff-frame lg:col-span-4">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquare className="h-5 w-5 text-cyan-400" />
              <span>Support Threads</span>
            </CardTitle>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setCreatingNew(true);
                setActiveId(null);
                setMessages([]);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> New
            </Button>
          </div>
          <CardDescription>Chat with admins.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-400">No support chats yet.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCreatingNew(false);
                  setActiveId(c.id);
                  loadThread(c.id);
                }}
                className={`w-full cursor-pointer rounded-xl border p-3 text-left text-xs transition ${
                  activeId === c.id && !creatingNew
                    ? 'border-amber-400/60 bg-amber-400/10 text-white'
                    : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{c.subject}</span>
                  <Badge variant={c.status === 'resolved' ? 'success' : c.status === 'replied' ? 'warning' : 'default'}>
                    {c.status}
                  </Badge>
                </div>
                <p className="mt-1 font-mono text-[10px] uppercase text-slate-400">{c.category}</p>
              </button>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="ax-ff-frame lg:col-span-8">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <span>{creatingNew ? 'Start New Support Chat' : 'Admin Support Live Chat'}</span>
            </CardTitle>
          </div>
          {activeId && !creatingNew && (
            <Button type="button" size="sm" variant="ghost" onClick={() => loadThread(activeId)}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          {!creatingNew && (
            <div className="max-h-80 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 p-4">
              {messages.length === 0 ? (
                <p className="text-center text-xs text-slate-400">No messages yet.</p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.sender_role === 'player' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                        m.sender_role === 'player'
                          ? 'bg-gradient-to-r from-[#FF7A00] to-[#FFB800] font-medium text-slate-950'
                          : 'border border-cyan-500/35 bg-slate-900 text-slate-100'
                      }`}
                    >
                      <p className="mb-0.5 font-mono text-[10px] font-bold uppercase opacity-75">
                        {m.sender_role === 'admin' ? 'Squad War Admin' : 'You'}
                      </p>
                      <p className="whitespace-pre-wrap">{m.body}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          <form onSubmit={handleSendMessage} className="space-y-3">
            {(creatingNew || !activeId) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Subject</Label>
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    required
                    placeholder="e.g. Payment UTR Verification"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Category</Label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as typeof category)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    <option value="payment">Payment / QR Help</option>
                    <option value="withdrawal">Withdrawal / Token Help</option>
                    <option value="room_id">Room ID / Password</option>
                    <option value="report">Report Player / Bug</option>
                    <option value="general">General Question</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Input
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                required
                placeholder="Type your message to Admin Support..."
                className="flex-1"
              />
              <Button type="submit" disabled={busy} className="ax-ff-btn-gold border-0">
                <Send className="h-4 w-4" />
                <span>Send</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

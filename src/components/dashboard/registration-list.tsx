'use client';

/**
 * File: src/components/dashboard/registration-list.tsx
 * Purpose: Player Dashboard interactive client component for wallet, teams, tickets, and profile flows.
 * Exports: RegistrationList.
 * APIs: /api/v1/registrations.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside authenticated /[locale]/dashboard/* pages under DashboardChrome.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { useRouter, Link } from '@/i18n/navigation';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface RegItem {
  id: string;
  status: string;
  submitted_at: string;
  rejection_reason: string | null;
  teams: { id: string; team_name: string; captain_id: string } | null;
  tournaments: { title_en: string; title_hi: string; slug: string; start_at: string } | null;
}

export function RegistrationList({ items, userId }: { items: RegItem[]; userId: string }) {
  const locale = useLocale();
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCancel = async (registrationId: string) => {
    setBusyId(registrationId);
    try {
      const res = await fetch('/api/v1/registrations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationId, status: 'cancelled' }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Could not cancel registration');
      else {
        toast.success('Registration cancelled, slot released, and any paid tokens refunded.');
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Tournament Registrations</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/tickets">VIP Match Tickets</Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/matches">Assigned Rooms</Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length === 0 ? (
          <p className="text-sm text-slate-400">No registrations submitted yet.</p>
        ) : (
          items.map((reg) => {
            const isCaptain = reg.teams?.captain_id === userId;
            return (
              <div
                key={reg.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div>
                  <p className="font-semibold text-white">
                    {reg.tournaments ? pickLocalized(locale, reg.tournaments.title_en, reg.tournaments.title_hi) : 'Tournament'}
                  </p>
                  <p className="text-xs text-slate-400">
                    Team: {reg.teams?.team_name} • Submitted {formatDateTime(reg.submitted_at, locale)}
                  </p>
                  {reg.rejection_reason && (
                    <p className="mt-1 text-xs text-rose-400">Reason: {reg.rejection_reason}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={reg.status === 'approved' ? 'success' : reg.status === 'rejected' ? 'danger' : 'default'}>
                    {reg.status}
                  </Badge>
                  {isCaptain && reg.status === 'pending' && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busyId === reg.id}
                      onClick={() => handleCancel(reg.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

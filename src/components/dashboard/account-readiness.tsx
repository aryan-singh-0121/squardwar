import { CheckCircle2, Circle, ArrowRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export function AccountReadinessChecklist({
  hasEmail,
  hasPhone,
  hasUid,
  hasTeams,
}: {
  hasEmail: boolean;
  hasPhone: boolean;
  hasUid: boolean;
  hasTeams: boolean;
}) {
  const steps = [
    {
      done: hasEmail || hasPhone,
      label: 'Verified Account Identity',
      detail: hasEmail && hasPhone ? 'Both Email & Mobile linked' : hasEmail ? 'Email verified (link Mobile optional)' : 'Mobile verified (link Email optional)',
      href: '/dashboard/settings',
      cta: hasEmail && hasPhone ? 'Manage' : 'Link Both',
    },
    {
      done: hasUid,
      label: 'Free Fire UID & Nickname',
      detail: hasUid ? 'UID & nickname verified in profile' : 'Required before joining Solo/Duo/Squad rosters',
      href: '/dashboard/profile',
      cta: hasUid ? 'Edit' : 'Add UID',
    },
    {
      done: hasTeams,
      label: 'Tournament Team & Registration',
      detail: hasTeams ? 'Active team roster configured' : 'Create or join a Solo, Duo, or Squad team',
      href: '/dashboard/teams',
      cta: hasTeams ? 'View Teams' : 'Build Team',
    },
  ];

  const completed = steps.filter((s) => s.done).length;

  return (
    <Card className="ax-glow-border">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-xl">Account Readiness Flow</CardTitle>
          <p className="text-xs text-slate-400">
            {completed} of {steps.length} competitive requirements completed
          </p>
        </div>
        <span className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
          {Math.round((completed / steps.length) * 100)}%
        </span>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-3">
        {steps.map((s) => (
          <div
            key={s.label}
            className={`flex flex-col justify-between rounded-xl border p-4 ${
              s.done
                ? 'border-emerald-500/30 bg-emerald-500/5'
                : 'border-amber-400/30 bg-amber-500/5'
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                {s.done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-amber-400 shrink-0" />
                )}
                <span className="text-sm font-bold text-white">{s.label}</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-400">{s.detail}</p>
            </div>
            <div className="mt-3">
              <Button variant="outline" size="sm" className="w-full justify-between" asChild>
                <Link href={s.href}>
                  <span>{s.cta}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

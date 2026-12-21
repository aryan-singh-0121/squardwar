/**
 * File: src/app/[locale]/admin/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin.
 * Controls Features: @/lib/supabase/server, @/lib/supabase/admin, @/features/auth/session.
 * Additional Controls: @/features/admin/staff-quotas, @/i18n/navigation, @/components/ui/card.
 * Exports: dynamic, AdminOverviewPage.
 * Tables: profiles, tournaments, matches, registrations, teams (+1 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAuthSessionContext } from '@/features/auth/session';
import { getStaffQuota } from '@/features/admin/staff-quotas';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Users,
  Trophy,
  Calendar,
  Flame,
  CheckCircle2,
  ClipboardList,
  Clock,
  Shield,
  Plus,
  Paintbrush,
  Gamepad2,
  Megaphone,
  History,
  Coins,
  Scale,
  BellRing,
  MessageSquare,
  UserCog,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams?: Promise<{ restricted?: string }>;
}) {
  const [session, sp, supabase] = await Promise.all([
    getAuthSessionContext(),
    searchParams ?? Promise.resolve({}),
    createServerSupabaseClient(),
  ]);
  const isSuperAdmin = session.roles.includes('super_admin');
  const db = createServiceRoleSupabaseClient() ?? supabase;
  const staffQuotaPromise =
    !isSuperAdmin && session.staffId && db ? getStaffQuota(session.staffId, db) : Promise.resolve(null);
  const statsBundle = db
    ? await Promise.all([
        isSuperAdmin ? db.from('profiles').select('id', { count: 'exact', head: true }) : Promise.resolve({ count: 0 }),
        db.from('tournaments').select('id', { count: 'exact', head: true }).in('status', ['registration_open', 'live']),
        db.from('tournaments').select('id', { count: 'exact', head: true }).eq('status', 'published'),
        db.from('matches').select('id', { count: 'exact', head: true }).eq('status', 'live'),
        db.from('tournaments').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
        db.from('registrations').select('id', { count: 'exact', head: true }),
        db.from('registrations').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        db.from('teams').select('id', { count: 'exact', head: true }),
        db
          .from('registrations')
          .select('id, submitted_at, teams(team_name), tournaments(title_en)')
          .eq('status', 'pending')
          .order('submitted_at', { ascending: false })
          .limit(5),
        isSuperAdmin
          ? db
              .from('admin_activity_logs')
              .select('id, action, target_type, created_at, profiles(username)')
              .order('created_at', { ascending: false })
              .limit(6)
          : Promise.resolve({ data: [] }),
        staffQuotaPromise,
      ])
    : null;

  const [
    { count: totalPlayers },
    { count: activeTournaments },
    { count: upcomingTournaments },
    { count: liveMatches },
    { count: completedTournaments },
    { count: totalRegistrations },
    { count: pendingApprovals },
    { count: activeTeams },
    { data: pendingRegs },
    { data: recentLogs },
    staffQuota,
  ] = statsBundle ?? [
    { count: 0 },
    { count: 0 },
    { count: 0 },
    { count: 0 },
    { count: 0 },
    { count: 0 },
    { count: 0 },
    { count: 0 },
    { data: [] },
    { data: [] },
    null,
  ];

  const allCards = [
    { label: 'Total Players', value: totalPlayers ?? 0, href: '/admin/players', icon: Users, color: 'text-cyan-400', fatherOnly: true },
    { label: 'Active Tournaments', value: activeTournaments ?? 0, href: '/admin/tournaments', icon: Trophy, color: 'text-emerald-400', fatherOnly: false },
    { label: 'Upcoming Tournaments', value: upcomingTournaments ?? 0, href: '/admin/tournaments', icon: Calendar, color: 'text-violet-400', fatherOnly: false },
    { label: 'Live Matches', value: liveMatches ?? 0, href: '/admin/matches', icon: Flame, color: 'text-rose-400', fatherOnly: false },
    { label: 'Completed Events', value: completedTournaments ?? 0, href: '/admin/tournaments', icon: CheckCircle2, color: 'text-cyan-300', fatherOnly: false },
    { label: 'Total Registrations', value: totalRegistrations ?? 0, href: '/admin/registrations', icon: ClipboardList, color: 'text-slate-300', fatherOnly: false },
    { label: 'Pending Approvals', value: pendingApprovals ?? 0, href: '/admin/registrations', icon: Clock, color: 'text-amber-400', fatherOnly: false },
    { label: 'Active Teams', value: activeTeams ?? 0, href: '/admin/matches', icon: Shield, color: 'text-indigo-400', fatherOnly: false },
  ];
  const cards = allCards.filter((card) => isSuperAdmin || !card.fatherOnly);

  return (
    <div className="space-y-6">
      {(sp as { restricted?: string })?.restricted === 'staff' && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/15 p-3.5 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Father Admin permissions are required for Wallet, User Controls, Staff Management, and CMS sections. Your Staff Admin account is scoped to Match Operations.
          </span>
        </div>
      )}

      {/* Clean Focused Command Header (only primary high-frequency actions; module nav lives cleanly below) */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/80 bg-slate-950/65 px-5 py-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
            {isSuperAdmin ? 'Operations Command Center' : 'Staff Match Operations'}
          </h1>
          <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
            {isSuperAdmin
              ? 'Manage tournaments, players, payments & website settings from one organized console.'
              : 'Create tournaments, update rooms & passwords, review registrations & declare results.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" asChild>
            <Link href="/admin/tournaments">
              <Plus className="h-4 w-4" /> New Tournament
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/matches">
              <Gamepad2 className="h-4 w-4 text-cyan-400" /> Matches &amp; Vault
            </Link>
          </Button>
          {isSuperAdmin ? (
            <Button size="sm" variant="secondary" asChild>
              <Link href="/admin/controls">
                <SlidersHorizontal className="h-4 w-4 text-amber-400" /> Site Controls
              </Link>
            </Button>
          ) : (
            <Button size="sm" variant="secondary" asChild>
              <Link href="/admin/registrations">
                <ClipboardList className="h-4 w-4 text-emerald-400" /> Review Queue
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Clickable Live Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {staffQuota && (
          <>
            <Card className="border-cyan-500/35 bg-slate-950/75">
              <CardContent className="p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  Assigned Matches
                </span>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
                  {staffQuota.matches_created_count} / {staffQuota.max_matches_limit}
                </p>
              </CardContent>
            </Card>
            <Card className="border-amber-500/35 bg-slate-950/75">
              <CardContent className="p-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Assigned Tokens
                </span>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
                  {staffQuota.tokens_used_count} / {staffQuota.assigned_tokens_limit}
                </p>
              </CardContent>
            </Card>
          </>
        )}
        {cards.map((c) => (
          <Link key={c.label} href={c.href} className="group block">
            <Card className="h-full border-slate-800/80 transition group-hover:border-cyan-400/45 group-hover:bg-slate-900/60">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-slate-200">
                    {c.label}
                  </span>
                  <c.icon className={`h-4 w-4 shrink-0 ${c.color}`} />
                </div>
                <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums sm:text-3xl">
                  {c.value}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {/* Priority Live Queues First */}
      <div className={`grid gap-5 ${isSuperAdmin ? 'lg:grid-cols-2' : ''}`}>
        <Card className="border-slate-800/80">
          <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800/70 py-3.5">
            <CardTitle className="flex items-center gap-2 text-base font-bold text-white">
              <Clock className="h-4 w-4 text-amber-400" />
              <span>Pending Registration Queue</span>
            </CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/registrations">Review All &rarr;</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5 pt-4">
            {(pendingRegs ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">All tournament registrations have been reviewed.</p>
            ) : (
              (pendingRegs ?? []).map((reg) => {
                const tm = Array.isArray(reg.teams) ? reg.teams[0] : reg.teams;
                const tr = Array.isArray(reg.tournaments) ? reg.tournaments[0] : reg.tournaments;
                return (
                  <Link
                    key={reg.id}
                    href="/admin/registrations"
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-sm transition hover:border-amber-400/40"
                  >
                    <div>
                      <p className="font-semibold text-white">{tm?.team_name}</p>
                      <p className="text-xs text-slate-400">{tr?.title_en}</p>
                    </div>
                    <Badge variant="warning">Pending</Badge>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        {isSuperAdmin && (
          <Card className="border-slate-800/80">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800/70 py-3.5">
              <CardTitle className="flex items-center gap-2 text-base font-bold text-white">
                <History className="h-4 w-4 text-cyan-400" />
                <span>Recent Admin Activity</span>
              </CardTitle>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/admin/logs">Audit Logs &rarr;</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-4">
              {(recentLogs ?? []).length === 0 ? (
                <p className="text-sm text-slate-400">No administrative actions logged yet.</p>
              ) : (
                (recentLogs ?? []).map((log) => {
                  const p = Array.isArray(log.profiles) ? log.profiles[0] : log.profiles;
                  return (
                    <div
                      key={log.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">{log.action}</p>
                        <p className="text-slate-400">
                          @{p?.username ?? 'system'} • {log.target_type}
                        </p>
                      </div>
                      <span className="font-mono text-slate-500">
                        {new Date(log.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Organized 4-Column Quick Access Directory */}
      <div className={`grid gap-4 sm:grid-cols-2 ${isSuperAdmin ? 'xl:grid-cols-4' : ''}`}>
        <Card className="border-cyan-500/25 bg-slate-950/70">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-cyan-300">
              <Trophy className="h-4 w-4" /> Tournaments &amp; Rooms
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-1.5 text-xs">
            <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-cyan-500/10" asChild>
              <Link href="/admin/tournaments">Tournaments &amp; Rooms</Link>
            </Button>
            <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-cyan-500/10" asChild>
              <Link href="/admin/matches">Matches &amp; Room Vault</Link>
            </Button>
            <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-cyan-500/10" asChild>
              <Link href="/admin/results">Scoreboard &amp; Stats</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/25 bg-slate-950/70">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-300">
              <Users className="h-4 w-4" /> {isSuperAdmin ? 'Players & Staff' : 'Registrations & Disputes'}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-1.5 text-xs">
            <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-emerald-500/10" asChild>
              <Link href="/admin/registrations">Registrations Check</Link>
            </Button>
            <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-emerald-500/10" asChild>
              <Link href="/admin/disputes"><Scale className="h-3.5 w-3.5" /> Reports &amp; Disputes</Link>
            </Button>
            {isSuperAdmin && (
              <>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-emerald-500/10" asChild>
                  <Link href="/admin/players">Players Directory</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-emerald-500/10" asChild>
                  <Link href="/admin/staff"><UserCog className="h-3.5 w-3.5" /> Staff Admins</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-emerald-500/10" asChild>
                  <Link href="/admin/support"><MessageSquare className="h-3.5 w-3.5" /> Support Chat</Link>
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        {isSuperAdmin && (
          <>
            <Card className="border-amber-500/25 bg-slate-950/70">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-amber-300">
                  <Coins className="h-4 w-4" /> Wallet &amp; Treasury
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-1.5 text-xs">
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-amber-500/10" asChild>
                  <Link href="/admin/payments">UTR Payments</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-amber-500/10" asChild>
                  <Link href="/admin/payouts">Withdrawals</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-amber-500/10" asChild>
                  <Link href="/admin/tokens">Win Credit &amp; Pool</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-amber-500/10" asChild>
                  <Link href="/admin/ledger">Treasury Ledger</Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="border-violet-500/25 bg-slate-950/70">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-violet-300">
                  <Paintbrush className="h-4 w-4" /> Site &amp; Alerts
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-1.5 text-xs">
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-violet-500/10" asChild>
                  <Link href="/admin/controls"><SlidersHorizontal className="h-3.5 w-3.5" /> Site Controls</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-violet-500/10" asChild>
                  <Link href="/admin/notifications"><BellRing className="h-3.5 w-3.5" /> Push Alerts</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-violet-500/10" asChild>
                  <Link href="/admin/announcements"><Megaphone className="h-3.5 w-3.5" /> Announcements</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-violet-500/10" asChild>
                  <Link href="/admin/cms">Website CMS</Link>
                </Button>
                <Button size="sm" variant="ghost" className="justify-start text-slate-200 hover:bg-violet-500/10" asChild>
                  <Link href="/admin/logs">Audit Logs</Link>
                </Button>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}

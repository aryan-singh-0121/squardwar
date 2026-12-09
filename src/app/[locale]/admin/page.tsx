import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { SiteMasterControls } from '@/components/admin/site-master-controls';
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
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AdminOverviewPage() {
  const supabase = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
  const [siteSettings, statsBundle] = await Promise.all([
    getPublishedSiteSettings(true),
    supabase
      ? Promise.all([
          supabase.from('tournaments').select('id, title_en, slug, status').order('created_at', { ascending: false }).limit(12),
          supabase.from('profiles').select('id', { count: 'exact', head: true }),
          supabase.from('tournaments').select('id', { count: 'exact', head: true }).in('status', ['registration_open', 'live']),
          supabase.from('tournaments').select('id', { count: 'exact', head: true }).eq('status', 'published'),
          supabase.from('matches').select('id', { count: 'exact', head: true }).eq('status', 'live'),
          supabase.from('tournaments').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
          supabase.from('registrations').select('id', { count: 'exact', head: true }),
          supabase.from('registrations').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
          supabase.from('teams').select('id', { count: 'exact', head: true }),
          supabase
            .from('registrations')
            .select('id, submitted_at, teams(team_name), tournaments(title_en)')
            .eq('status', 'pending')
            .order('submitted_at', { ascending: false })
            .limit(5),
          supabase
            .from('admin_activity_logs')
            .select('id, action, target_type, created_at, profiles(username)')
            .order('created_at', { ascending: false })
            .limit(6),
        ])
      : Promise.resolve(null),
  ]);

  const [
    { data: tournamentSummaryList },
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
  ] = statsBundle ?? [
    { data: [] },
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
  ];

  const cards = [
    { label: 'Total Players', value: totalPlayers ?? 0, icon: Users, color: 'text-cyan-400' },
    { label: 'Active Tournaments', value: activeTournaments ?? 0, icon: Trophy, color: 'text-emerald-400' },
    { label: 'Upcoming Tournaments', value: upcomingTournaments ?? 0, icon: Calendar, color: 'text-violet-400' },
    { label: 'Live Matches', value: liveMatches ?? 0, icon: Flame, color: 'text-rose-400' },
    { label: 'Completed Events', value: completedTournaments ?? 0, icon: CheckCircle2, color: 'text-cyan-300' },
    { label: 'Total Registrations', value: totalRegistrations ?? 0, icon: ClipboardList, color: 'text-slate-300' },
    { label: 'Pending Approvals', value: pendingApprovals ?? 0, icon: Clock, color: 'text-amber-400' },
    { label: 'Active Teams', value: activeTeams ?? 0, icon: Shield, color: 'text-indigo-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">Operations Command Center</h1>
          <p className="mt-1 text-sm text-slate-400 sm:text-base">
            Real-time telemetry, pending team approvals, and full website customization controls.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" asChild>
            <Link href="/admin/tournaments">
              <Plus className="h-4 w-4" /> New Tournament
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/matches">
              <Gamepad2 className="h-4 w-4 text-cyan-400" /> Rooms & Matches
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/announcements">
              <Megaphone className="h-4 w-4 text-violet-400" /> Send Push / Alert
            </Link>
          </Button>
          <Button size="sm" variant="secondary" asChild>
            <Link href="/admin/cms">
              <Paintbrush className="h-4 w-4 text-emerald-400" /> Website Studio
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className="transition hover:border-cyan-400/35">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {c.label}
                </span>
                <c.icon className={`h-4 w-4 ${c.color}`} />
              </div>
              <p className="mt-2 font-display text-3xl font-bold text-white tabular-nums sm:text-4xl">
                {c.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 100% Whole-Site Quick Master Switchboard */}
      <SiteMasterControls
        initialSettings={siteSettings}
        tournaments={(tournamentSummaryList ?? []) as never[]}
      />

      {/* Differentiated Functional Workspaces */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-cyan-500/30 bg-slate-950/75">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-cyan-300">
              <Trophy className="h-4 w-4" /> Tournaments &amp; Rooms
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="text-slate-400">Create paid lobbies, set Room ID/Password &amp; fill player UIDs per side.</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button size="sm" variant="outline" asChild><Link href="/admin/tournaments">Tournaments</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/matches">Room Seats &amp; UIDs</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/results">Results</Link></Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-emerald-500/30 bg-slate-950/75">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-emerald-300">
              <Users className="h-4 w-4" /> User Profiles &amp; Moderation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="text-slate-400">Lookup 6-digit User IDs, view full profiles, reviews, reports, freeze/pause &amp; notify.</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button size="sm" variant="outline" asChild><Link href="/admin/players">User Profiles</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/registrations">Registrations</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/disputes"><Scale className="h-3 w-3" /> Reports</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/support"><MessageSquare className="h-3 w-3" /> Chat</Link></Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-500/30 bg-slate-950/75">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-amber-300">
              <Coins className="h-4 w-4" /> Payments &amp; Wallet
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="text-slate-400">UPI Payments, <code>amarmgr229@gmail.com</code> Auto-Verify, Tokens &amp; Withdrawals.</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button size="sm" variant="outline" asChild><Link href="/admin/payments">Payments &amp; UPI</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/payouts">Tokens &amp; Payouts</Link></Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-violet-500/30 bg-slate-950/75">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-violet-300">
              <Paintbrush className="h-4 w-4" /> Site, Alerts &amp; Logs
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <p className="text-slate-400">Broadcast push alerts, customize theme CMS, media &amp; audit logs.</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Button size="sm" variant="outline" asChild><Link href="/admin/notifications"><BellRing className="h-3 w-3" /> Push</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/cms">CMS</Link></Button>
              <Button size="sm" variant="outline" asChild><Link href="/admin/logs">Logs</Link></Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Clock className="h-5 w-5 text-amber-400" />
              <span>Pending Registration Queue</span>
            </CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/registrations">Review All</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {(pendingRegs ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">All tournament registrations have been reviewed.</p>
            ) : (
              (pendingRegs ?? []).map((reg) => {
                const tm = Array.isArray(reg.teams) ? reg.teams[0] : reg.teams;
                const tr = Array.isArray(reg.tournaments) ? reg.tournaments[0] : reg.tournaments;
                return (
                  <div
                    key={reg.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-white">{tm?.team_name}</p>
                      <p className="text-xs text-slate-400">{tr?.title_en}</p>
                    </div>
                    <Badge variant="warning">Pending</Badge>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <History className="h-5 w-5 text-cyan-400" />
              <span>Recent Admin Activity</span>
            </CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/logs">Audit Logs</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {(recentLogs ?? []).length === 0 ? (
              <p className="text-sm text-slate-400">No administrative actions logged yet.</p>
            ) : (
              (recentLogs ?? []).map((log) => {
                const p = Array.isArray(log.profiles) ? log.profiles[0] : log.profiles;
                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs"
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
      </div>
    </div>
  );
}

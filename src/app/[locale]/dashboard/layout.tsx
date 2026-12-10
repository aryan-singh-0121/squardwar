import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import {
  LayoutDashboard,
  User,
  Users,
  ClipboardCheck,
  CalendarClock,
  Award,
  Trophy,
  Bell,
  LifeBuoy,
  Settings,
  Ticket,
  Wallet,
  History,
  PlusCircle,
  ReceiptText,
  Download,
} from 'lucide-react';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
import { redirect } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerMfaState } from '@/lib/auth/mfa';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { getUserAdminControl } from '@/features/admin/user-controls';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Player Dashboard',
  robots: { index: false, follow: false, nocache: true },
};

export default async function DashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getAuthSessionContext();

  if (!session.configured) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Supabase Not Configured</h1>
        <p className="mt-2 text-sm text-slate-400">
          Add your Supabase credentials in <code>.env.local</code> to access the Player Dashboard.
        </p>
      </div>
    );
  }

  if (!session.user) {
    redirect(`/${locale}/login?next=/${locale}/dashboard`);
  }

  const supabase = await createServerSupabaseClient();
  if (supabase) {
    const isAdminAccount = isAnyAdmin(session.roles) && !session.ffadminUsername;
    const mfa = await getServerMfaState(supabase, isAdminAccount);
    if (mfa.requiresOtpVerification) {
      redirect(`/${locale}/mfa?mode=verify&next=/${locale}/dashboard`);
    }
  }

  const [t, userControl] = await Promise.all([
    getTranslations('dashboard'),
    getUserAdminControl(session.user.id),
  ]);

  const navItems = [
    { href: '/dashboard', label: t('nav.overview'), icon: LayoutDashboard },
    { href: '/dashboard/profile', label: t('nav.profile'), icon: User },
    { href: '/dashboard/tickets', label: t('nav.tickets'), icon: Ticket },
    { href: '/dashboard/wallet', label: t('nav.wallet'), icon: Wallet },
    { href: '/dashboard/wallet?tab=buy', label: 'Buy A Tokens', icon: PlusCircle },
    { href: '/dashboard/wallet?tab=history', label: 'Wallet History', icon: ReceiptText },
    { href: '/dashboard/teams', label: t('nav.teams'), icon: Users },
    { href: '/dashboard/registrations', label: t('nav.registrations'), icon: ClipboardCheck },
    { href: '/dashboard/matches', label: t('nav.matches'), icon: CalendarClock },
    { href: '/dashboard/history', label: 'Match History (A-Z)', icon: History },
    { href: '/dashboard/results', label: t('nav.results'), icon: Award },
    { href: '/leaderboard', label: t('nav.leaderboard'), icon: Trophy },
    { href: '/dashboard/notifications', label: t('nav.notifications'), icon: Bell },
    { href: '/dashboard/support', label: t('nav.support'), icon: LifeBuoy },
    { href: '/dashboard/settings', label: t('nav.settings'), icon: Settings },
  ];

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 lg:flex-row lg:px-8">
      <aside className="w-full shrink-0 lg:w-64">
        <div className="ax-glass-card rounded-2xl p-4">
          <div className="mb-4 border-b border-slate-800 pb-4">
            <p className="font-display text-lg font-bold text-white">
              {session.profile?.game_nickname || session.profile?.username || 'Player'}
            </p>
            <p className="text-xs text-slate-400">
              @{session.profile?.username} • <span className="font-mono text-amber-300">ID #{userControl.user_code}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge variant={session.profile?.account_status === 'active' ? 'success' : 'danger'}>
                {session.profile?.account_status ?? 'active'}
              </Badge>
              {userControl.is_frozen && <Badge variant="danger">Account Frozen</Badge>}
              {userControl.is_paused && <Badge variant="warning">Paused</Badge>}
              {userControl.withdraw_paused && <Badge variant="warning">Withdraw Paused</Badge>}
            </div>
          </div>

          <nav className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800/70 hover:text-cyan-300 sm:text-sm"
              >
                <item.icon className="h-4 w-4 text-cyan-400 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            ))}
            <a
              href={SQUADWAR_APK_DOWNLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="col-span-2 mt-1 flex items-center gap-2.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-100 transition hover:bg-cyan-500/20 sm:col-span-3 sm:text-sm lg:col-span-1"
            >
              <Download className="h-4 w-4 text-cyan-300 shrink-0" />
              <span className="truncate">{locale === 'hi' ? 'Android App (APK)' : 'Download Android APK'}</span>
            </a>
          </nav>
        </div>
      </aside>

      <div className="min-w-0 flex-1 space-y-6">{children}</div>
    </div>
  );
}

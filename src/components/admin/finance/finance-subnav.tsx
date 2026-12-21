'use client';

/**
 * File: src/components/admin/finance/finance-subnav.tsx
 * Kya Kam Hai (Job): Admin Console component (finance-subnav) managing tournament/match/player/finance operations.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FinanceSubnav.
 * Dependencies: lucide-react, @/i18n/navigation, @/features/wallet/treasury.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { BookOpen, Coins, CreditCard, Sparkles } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import type { TreasuryPoolStatus } from '@/features/wallet/treasury';

const FINANCE_TABS = [
  { href: '/admin/payments', label: 'Payments & UPI', icon: CreditCard },
  { href: '/admin/payouts', label: 'Withdrawals', icon: Coins },
  { href: '/admin/tokens', label: 'Win Credit & Adjust', icon: Sparkles },
  { href: '/admin/ledger', label: 'Treasury & Ledger', icon: BookOpen },
] as const;

export function FinanceSubnav({ treasury }: { treasury?: TreasuryPoolStatus | null }) {
  const pathname = usePathname() ?? '/admin/payments';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/85 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {FINANCE_TABS.map((tab) => {
            const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  active
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <tab.icon className="h-3.5 w-3.5 text-amber-400" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>

        {treasury && (
          <div className="flex flex-wrap items-center gap-3 px-2 font-mono text-[11px] text-slate-300">
            <span>
              Pool Left: <strong className="text-emerald-300">{treasury.availableVaultA.toLocaleString()}</strong>/10k
            </span>
            <span>
              In Users: <strong className="text-amber-300">{treasury.inUsersA.toLocaleString()} A</strong>
            </span>
            <span>
              Withdrawn: <strong className="text-violet-300">{treasury.withdrawnA.toLocaleString()} A</strong>
            </span>
            <span>
              AR Left: <strong className="text-cyan-300">{treasury.availableVaultAR.toLocaleString()}</strong>/10k
            </span>
            {(treasury.pendingTopupAR > 0 || treasury.pendingTopupA > 0) && (
              <span>
                Pending UTR: <strong className="text-emerald-300">₹{treasury.pendingTopupAR || treasury.pendingTopupA}</strong>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

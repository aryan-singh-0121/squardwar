'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, BarChart3 } from 'lucide-react';

export function DashboardOverviewExtras({
  statsCountLabel,
  children,
}: {
  statsCountLabel: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="ax-glass-card flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-800/90 px-4 py-3 text-left transition hover:border-cyan-400/45"
      >
        <div className="flex items-center gap-2.5">
          <BarChart3 className="h-4 w-4 text-cyan-400" />
          <span className="text-sm font-semibold text-white">
            More Functions: Stats, Account Readiness &amp; Match Log
          </span>
          <span className="hidden rounded-md bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-400 sm:inline">
            {statsCountLabel}
          </span>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {open && <div className="space-y-6">{children}</div>}
    </div>
  );
}

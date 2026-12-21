'use client';

/**
 * File: src/components/tournament/tournament-scoring-toggle.tsx
 * Purpose: Tournament UI client component handling lobby cards, filtering, seat maps, or enrollment.
 * Exports: TournamentScoringToggle.
 * Key internal imports: @/components/ui/badge.
 * Client Component ('use client') | Hooks: useState.
 * Scope: Rendered on /, /tournaments, /[slug] detail pages, and mode-specific SEO landing views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { ChevronDown, ChevronUp, Crosshair, Shield } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function TournamentScoringToggle({
  killPoints = 1,
  placementPoints,
}: {
  killPoints?: number;
  placementPoints?: Record<string, number> | null;
}) {
  const [open, setOpen] = useState(false);
  const entries = Object.entries(
    placementPoints && Object.keys(placementPoints).length > 0
      ? placementPoints
      : { '1': 12, '2': 9, '3': 8, '4': 7, '5': 6, '6': 5 }
  ).slice(0, 6);

  return (
    <div className="rounded-2xl border border-cyan-400/25 bg-[#0B101C]/95 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase text-white sm:text-base">
            <Shield className="h-4 w-4 text-cyan-400" />
            Scoring
          </span>
          <Badge variant="success" className="gap-1 font-mono text-[10px]">
            <Crosshair className="h-3 w-3" /> +{killPoints} / Kill
          </Badge>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/12 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
        >
          <span>{open ? 'Hide Pts Details' : 'Pts Details'}</span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {open && (
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-800/80 pt-3 text-center sm:grid-cols-6">
          {entries.map(([rank, pts]) => (
            <div key={rank} className="rounded-xl border border-slate-800 bg-slate-950/75 px-2 py-2">
              <p className="font-mono text-[10px] font-bold uppercase text-slate-400">Rank #{rank}</p>
              <p className="font-display text-base font-black text-white">{pts} pts</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

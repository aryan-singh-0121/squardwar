'use client';

/**
 * File: src/components/tournament/tournament-rules-toggle.tsx
 * Purpose: Tournament UI client component handling lobby cards, filtering, seat maps, or enrollment.
 * Exports: TournamentRulesToggle.
 * Key internal imports: @/components/ui/card.
 * Client Component ('use client') | Hooks: useState.
 * Scope: Rendered on /, /tournaments, /[slug] detail pages, and mode-specific SEO landing views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Flame, Gamepad2, MapPin } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function TournamentRulesToggle({
  labelTitle,
  summaryLine,
  rules,
  mapName,
  regEndLabel,
  modeLabel,
}: {
  labelTitle: string;
  summaryLine: string;
  rules: string[];
  mapName: string;
  regEndLabel?: string;
  modeLabel: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Card className="ax-ff-frame border-amber-500/25">
      <CardHeader className="px-3.5 py-2.5 pb-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wide text-white">
            <Flame className="h-3.5 w-3.5 text-orange-400" />
            <span>{labelTitle}</span>
          </CardTitle>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/25"
          >
            <span>{expanded ? 'Hide Rules' : 'Read Rules'}</span>
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 px-3.5 pb-2.5 pt-0">
        <p className="text-[11px] leading-snug text-slate-300 sm:text-xs">
          {summaryLine}
        </p>

        {expanded && (
          <div className="space-y-1.5 rounded-lg border border-slate-800/90 bg-slate-950/75 p-2.5">
            {rules.map((ruleText, idx) => (
              <div
                key={`${idx}-${ruleText.slice(0, 16)}`}
                className="flex items-start gap-2 text-[11px] text-slate-200 sm:text-xs"
              >
                <span className="font-mono font-bold text-amber-300">{idx + 1}.</span>
                <p>{ruleText}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-3 border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3 text-cyan-400" /> {mapName}
          </span>
          {regEndLabel && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-amber-400" /> Reg closes {regEndLabel}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Gamepad2 className="h-3 w-3 text-emerald-400" /> {modeLabel}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

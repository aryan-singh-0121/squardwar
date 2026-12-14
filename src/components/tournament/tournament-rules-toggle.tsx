'use client';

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
  regEndLabel: string;
  modeLabel: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Card className="ax-ff-frame border-amber-500/25">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 font-display text-lg uppercase text-white">
            <Flame className="h-4 w-4 text-orange-400" />
            <span>{labelTitle}</span>
          </CardTitle>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 cursor-pointer"
          >
            <span>{expanded ? 'Hide Rules' : 'Read Rules'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
          {summaryLine}
        </p>

        {expanded && (
          <div className="space-y-2 rounded-xl border border-slate-800/90 bg-slate-950/75 p-3">
            {rules.map((ruleText, idx) => (
              <div
                key={`${idx}-${ruleText.slice(0, 16)}`}
                className="flex items-start gap-2.5 text-xs text-slate-200 sm:text-sm"
              >
                <span className="font-mono font-bold text-amber-300">{idx + 1}.</span>
                <p>{ruleText}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-4 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-cyan-400" /> {mapName}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-400" /> Reg closes {regEndLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Gamepad2 className="h-3.5 w-3.5 text-emerald-400" /> {modeLabel}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

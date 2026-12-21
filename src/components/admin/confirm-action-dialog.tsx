'use client';

/**
 * File: src/components/admin/confirm-action-dialog.tsx
 * Kya Kam Hai (Job): Admin Console component (confirm-action-dialog) managing tournament/match/player/finance operations.
 * Controls Features: @/components/ui/button, @/components/ui/input, @/components/ui/label.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ConfirmActionDialog.
 * Dependencies: lucide-react, @/components/ui/button, @/components/ui/input, @/components/ui/label.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { ShieldAlert, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function ConfirmActionDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm & Save',
  variant = 'warning',
  showReason = false,
  requireReason = false,
  reasonLabel = 'Action Reason (saved in audit log)',
  reasonPlaceholder = 'Enter reason...',
  reasonValue = '',
  onReasonChange,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  showReason?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  reasonValue?: string;
  onReasonChange?: (val: string) => void;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  if (!open) return null;

  const isDanger = variant === 'danger';
  const isPrimary = variant === 'primary';
  const borderCls = isDanger
    ? 'border-rose-500/60'
    : isPrimary
      ? 'border-cyan-400/50'
      : 'border-amber-400/55';
  const iconCls = isDanger ? 'text-rose-400' : isPrimary ? 'text-cyan-300' : 'text-amber-300';
  const Icon = isDanger ? ShieldAlert : isPrimary ? CheckCircle2 : AlertTriangle;
  const reasonInvalid = requireReason && reasonValue.trim().length < 3;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className={`w-full max-w-md rounded-2xl border ${borderCls} bg-[#0b1122] p-5 shadow-2xl space-y-4`}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconCls}`} />
            <div>
              <h3 id="confirm-action-title" className="font-display text-lg font-bold text-white">
                {title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {showReason && onReasonChange && (
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-300">
              {reasonLabel} {requireReason ? '*' : '(optional)'}
            </Label>
            <Input
              value={reasonValue}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder={reasonPlaceholder}
              autoFocus
            />
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800">
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isDanger ? 'destructive' : isPrimary ? 'default' : 'secondary'}
            disabled={busy || reasonInvalid}
            onClick={() => void onConfirm()}
          >
            {busy ? 'Saving...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

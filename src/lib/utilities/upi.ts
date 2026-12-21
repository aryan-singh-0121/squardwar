/**
 * File: src/lib/utilities/upi.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: SQUAD_WAR_UPI_ID, isValidUpiId, buildUpiPaymentUri.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export const SQUAD_WAR_UPI_ID = 'amarmgr229-2@okhdfcbank';
const SQUAD_WAR_UPI_NAME = 'Squad War';

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/;

export function isValidUpiId(upi: string | null | undefined): boolean {
  return Boolean(upi && UPI_ID_REGEX.test(upi.trim()));
}

export function buildUpiPaymentUri({
  amountInr,
  note = 'Squad War AR-Token',
  upiId = SQUAD_WAR_UPI_ID,
}: {
  amountInr: number;
  note?: string;
  upiId?: string;
}): string {
  const safeAmount = Math.max(1, Math.round(amountInr));
  const cleanUpi = isValidUpiId(upiId) ? upiId.trim() : SQUAD_WAR_UPI_ID;
  const params = new URLSearchParams({
    pa: cleanUpi,
    pn: SQUAD_WAR_UPI_NAME,
    am: String(safeAmount),
    cu: 'INR',
    tn: note.slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}

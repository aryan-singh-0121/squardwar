/**
 * Shared rules for first-time match result declaration vs passcode-protected edits.
 */
export const ADMIN_RESULT_EDIT_PASSCODE = '922915';

export function isValidResultEditPasscode(code: string | null | undefined): boolean {
  return String(code ?? '').trim() === ADMIN_RESULT_EDIT_PASSCODE;
}

export function computeDeclaredNetDelta(nextTokens: number, previousTokens: number): number {
  const safeNext = Math.max(0, Math.round(Number(nextTokens) || 0));
  const safePrev = Math.max(0, Math.round(Number(previousTokens) || 0));
  return safeNext - safePrev;
}

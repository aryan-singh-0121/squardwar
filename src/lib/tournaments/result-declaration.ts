/**
 * File: src/lib/tournaments/result-declaration.ts
 * Kya Kam Hai (Job): Infrastructure library (tournaments/result-declaration) shared across middleware, APIs & SSR.
 * Controls Features: Passcode-protected (922915) post-award winner/token edits.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ADMIN_RESULT_EDIT_PASSCODE, isValidResultEditPasscode, computeDeclaredNetDelta.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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

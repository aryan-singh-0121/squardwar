/**
 * File: src/lib/tournaments/result-declaration.ts
 * Kya Kam Hai (Job): Infrastructure library (tournaments/result-declaration) shared across middleware, APIs & SSR.
 * Controls Features: Passcode-protected (922915) post-award winner/token edits.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ADMIN_RESULT_EDIT_PASSCODE, isValidResultEditPasscode, computeDeclaredNetDelta.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import crypto from 'node:crypto';

export const ADMIN_RESULT_EDIT_PASSCODE =
  (process.env.ADMIN_RESULT_EDIT_PASSCODE ?? '').trim() || '922915';

function safeComparePasscode(expected: string, candidate: string): boolean {
  const expectedBuf = Buffer.from(expected, 'utf8');
  const candidateBuf = Buffer.from(candidate, 'utf8');
  if (expectedBuf.length !== candidateBuf.length) {
    crypto.timingSafeEqual(expectedBuf, expectedBuf);
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

export function isValidResultEditPasscode(code: string | null | undefined): boolean {
  const expected = (process.env.ADMIN_RESULT_EDIT_PASSCODE ?? '').trim() || ADMIN_RESULT_EDIT_PASSCODE;
  const candidate = String(code ?? '').trim();
  if (!expected || !candidate) return false;
  return safeComparePasscode(expected, candidate);
}

export function computeDeclaredNetDelta(nextTokens: number, previousTokens: number): number {
  const safeNext = Math.max(0, Math.round(Number(nextTokens) || 0));
  const safePrev = Math.max(0, Math.round(Number(previousTokens) || 0));
  return safeNext - safePrev;
}

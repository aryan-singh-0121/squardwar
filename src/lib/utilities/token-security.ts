/**
 * File: src/lib/utilities/token-security.ts
 * Kya Kam Hai (Job): Infrastructure library (utilities/token-security) shared across middleware, APIs & SSR.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: signWalletLedgerReceipt, signFreeFireVerificationToken, verifyFreeFireVerificationToken, verifyWebhookSecret, ParsedUpiEmailPayment, parseUpiPaymentEmailText.
 * Dependencies: node:crypto.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

function getLedgerSigningSecret(): string {
  const serverSecret =
    process.env.WALLET_RECEIPT_SECRET?.trim() ||
    process.env.FFADMIN_SESSION_SECRET?.trim() ||
    process.env.RATE_LIMIT_SALT?.trim();

  if (serverSecret) {
    return serverSecret;
  }

  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    throw new Error('WALLET_RECEIPT_SECRET, FFADMIN_SESSION_SECRET, or RATE_LIMIT_SALT must be set in production for ledger receipts.');
  }

  return 'arenax-ledger-integrity-dev-only';
}

/**
 * Generates a short verifiable server-side HMAC-SHA256 seal for a user's wallet state
 * so client views can display an integrity stamp and detect payload tampering.
 */
export function signWalletLedgerReceipt(payload: {
  userId: string;
  balance: number;
  totalEarned: number;
  totalWithdrawn: number;
}): string {
  const canonical = `${payload.userId}:${payload.balance}:${payload.totalEarned}:${payload.totalWithdrawn}`;
  return createHmac('sha256', getLedgerSigningSecret())
    .update(canonical)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

interface FreeFireVerificationPayload {
  v: 1;
  u: string;
  uid: string;
  r: string;
  n: string;
  l: number | null;
  exp: number;
}

/**
 * Issues a short-lived HMAC-signed token for a verified Free Fire UID lookup so immediate
 * match join or profile lock requests can verify UID details without repeating an external API call.
 */
export function signFreeFireVerificationToken(params: {
  userId: string;
  uid: string;
  region: string;
  nickname: string;
  level: number | null;
  ttlMs?: number;
}): string {
  const payload: FreeFireVerificationPayload = {
    v: 1,
    u: params.userId,
    uid: params.uid,
    r: params.region.toUpperCase(),
    n: params.nickname.trim().slice(0, 40),
    l: typeof params.level === 'number' && Number.isFinite(params.level) ? Math.min(200, Math.max(1, Math.round(params.level))) : null,
    exp: Date.now() + (params.ttlMs ?? 15 * 60 * 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getLedgerSigningSecret()).update(`ffuid:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

/**
 * Validates a short-lived Free Fire UID verification token against caller identity, UID, and region.
 */
export function verifyFreeFireVerificationToken(
  token: string | null | undefined,
  expected: { userId: string; uid: string; region: string }
): { nickname: string; level: number | null } | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig || encoded.length > 768 || sig.length > 128) return null;

  try {
    const expectedSig = createHmac('sha256', getLedgerSigningSecret())
      .update(`ffuid:${encoded}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<FreeFireVerificationPayload>;
    if (
      parsed.v !== 1 ||
      parsed.u !== expected.userId ||
      parsed.uid !== expected.uid ||
      parsed.r !== expected.region.toUpperCase() ||
      typeof parsed.n !== 'string' ||
      parsed.n.trim().length < 1 ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }

    return {
      nickname: parsed.n.trim().slice(0, 40),
      level: typeof parsed.l === 'number' && Number.isFinite(parsed.l) ? parsed.l : null,
    };
  } catch {
    return null;
  }
}

export function verifyWebhookSecret(provided: string | null | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided.trim());
  const b = Buffer.from(expected.trim());
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface ParsedUpiEmailPayment {
  amountInr: number | null;
  utrReference: string | null;
  payerHint: string | null;
}

/**
 * Extracts payment amount (INR) and UPI UTR / Reference ID from standard
 * Indian UPI / bank email alerts (SBI, HDFC, ICICI, Axis, GPay, PhonePe, Paytm).
 */
export function parseUpiPaymentEmailText(text: string): ParsedUpiEmailPayment {
  const normalized = text.replace(/\r\n/g, '\n');

  const amountMatch = normalized.match(
    /(?:rs\.?|inr|₹)\s*([0-9]{1,6}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)/i
  );
  const amountInr = amountMatch
    ? Math.round(Number(amountMatch[1].replace(/,/g, '')))
    : null;

  // Match explicit UPI/UTR/Ref/RRN keywords followed by 8-18 alphanumeric chars, or standalone 12-digit UTR
  const refKeywordMatch = normalized.match(
    /(?:utr|rrn|ref(?:\s*no\.?|\s*id)?|upi\s*(?:ref|id|txn)|transaction\s*(?:id|ref))\s*[:#\-]?\s*([A-Z0-9]{8,22})/i
  );
  const standaloneTwelveMatch = normalized.match(/\b([0-9]{12})\b/);
  const utrReference = refKeywordMatch?.[1] ?? standaloneTwelveMatch?.[1] ?? null;

  const payerMatch = normalized.match(/(?:from|by|vpa)\s+([a-zA-Z0-9._@-]{4,60})/i);

  return {
    amountInr: Number.isFinite(amountInr) && (amountInr ?? 0) > 0 ? amountInr : null,
    utrReference: utrReference ? utrReference.toUpperCase() : null,
    payerHint: payerMatch?.[1] ?? null,
  };
}

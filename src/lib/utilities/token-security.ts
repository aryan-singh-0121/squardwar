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

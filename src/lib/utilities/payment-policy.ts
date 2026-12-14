/**
 * Centralized payment & token economy policy flags.
 *
 * Real INR movement (UPI/PG top-ups and INR withdrawals) stays disabled by default
 * until a licensed payment gateway, KYC/age checks, and tax/refund rules are configured.
 */

export const REAL_INR_DISABLED_CODE = 'REAL_INR_DISABLED';
export const TOKEN_ENTRY_REQUIRED_CODE = 'TOKEN_ENTRY_REQUIRED';

export const REAL_INR_DISABLED_MESSAGE =
  'Real ₹ deposits and INR withdrawals are currently disabled pending payment provider, KYC, and compliance activation. Existing A Tokens and AR Tokens remain usable for match play.';

export const DIRECT_QR_MATCH_DISABLED_MESSAGE =
  'Paid tournaments accept A Tokens or AR Tokens from your Wallet only. Direct UPI QR match entries are disabled.';

export function isRealInrMovementEnabled(): boolean {
  return process.env.NEXT_PUBLIC_REAL_INR_ENABLED?.trim().toLowerCase() === 'true';
}

export function isManualArTopupRequestEnabled(): boolean {
  return (
    isRealInrMovementEnabled() ||
    process.env.NEXT_PUBLIC_MANUAL_AR_TOPUP_ENABLED?.trim().toLowerCase() === 'true'
  );
}

export function isWithdrawalRequestEnabled(): boolean {
  return isRealInrMovementEnabled() || isManualArTopupRequestEnabled();
}

export function isDirectQrMatchEntryAllowed(): boolean {
  return (
    isRealInrMovementEnabled() &&
    process.env.NEXT_PUBLIC_ALLOW_DIRECT_QR_MATCH_ENTRY?.trim().toLowerCase() === 'true'
  );
}

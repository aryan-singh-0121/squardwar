/**
 * File: src/lib/utilities/error-message.ts
 * Kya Kam Hai (Job): Converts raw backend/Postgres RPC error strings into clean, user-friendly title + description objects for API responses and toast popups.
 * Controls Features: Friendly match-join error messages (no raw UPPER_SNAKE_CASE error prefixes leaked to players).
 * Security & Parity: Preserves the canonical machine `code` in API JSON alongside human-readable copy.
 * Exports: ParsedUiError, formatJoinError.
 * Dependencies: none.
 * Runtime Scope: Shared Client/Server Utility | Squad War Platform.
 */

export interface ParsedUiError {
  code: string | null;
  title: string;
  description: string;
  message: string;
}

const KNOWN_ERROR_TITLES: Record<string, string> = {
  INSUFFICIENT_A_TOKENS: 'Not Enough A Tokens',
  INSUFFICIENT_AR_TOKENS: 'Not Enough AR Tokens',
  INSUFFICIENT_WALLET_TOKENS: 'Insufficient Token Balance',
  INSUFFICIENT_AVAILABLE_TOKENS: 'Not Enough Available Tokens',
  TOKEN_ENTRY_REQUIRED: 'Wallet Tokens Required',
  TOURNAMENT_FULL: 'Lobby Full',
  SEAT_TAKEN: 'Seat Already Taken',
  TOURNAMENT_ALREADY_STARTED: 'Match Already Started',
  REGISTRATION_CLOSED: 'Registration Closed',
  REGISTRATION_DEADLINE_PASSED: 'Registration Closed',
  ACCOUNT_RESTRICTED: 'Account Restricted',
  UID_ALREADY_IN_USE: 'UID Already Linked',
  CONCURRENT_BALANCE_ERROR: 'Please Try Again',
  INVALID_IGN: 'Invalid Free Fire Name',
  INVALID_UID: 'Invalid Free Fire UID',
  ALREADY_REGISTERED: 'Already Joined',
};

function extractCodeAndDetail(raw: string): { code: string | null; detail: string } {
  const trimmed = raw.trim();
  const match = /^([A-Z][A-Z0-9_]{2,}):\s*(.+)$/.exec(trimmed);
  if (match) {
    return { code: match[1] ?? null, detail: (match[2] ?? '').trim() };
  }
  const bareCodeMatch = /^([A-Z][A-Z0-9_]{2,})$/.exec(trimmed);
  if (bareCodeMatch) {
    return { code: bareCodeMatch[1] ?? null, detail: '' };
  }
  return { code: null, detail: trimmed };
}

function buildDescription(code: string | null, detail: string): string {
  if (code === 'INSUFFICIENT_A_TOKENS') {
    const nums = /Need\s+(\d+).*?Available:\s*(\d+)/i.exec(detail);
    if (nums) {
      return `Need ${nums[1]} A Tokens to join (Available: ${nums[2]}). Use AR Tokens or add balance in Wallet.`;
    }
    return detail || 'Your A Token balance is too low. Use AR Tokens or add balance in Wallet.';
  }

  if (code === 'INSUFFICIENT_AR_TOKENS') {
    const nums = /Need\s+(\d+).*?Available:\s*(\d+)/i.exec(detail);
    if (nums) {
      return `Need ${nums[1]} AR Tokens to join (Available: ${nums[2]}). Use winning A Tokens or add balance in Wallet.`;
    }
    return detail || 'Your AR Token balance is too low. Use winning A Tokens or add balance in Wallet.';
  }

  if (code === 'CONCURRENT_BALANCE_ERROR') {
    return 'Balance changed during checkout. Please tap Confirm once more.';
  }

  if (detail) return detail;
  if (code && KNOWN_ERROR_TITLES[code]) return `${KNOWN_ERROR_TITLES[code]}. Please check and try again.`;
  return 'Could not confirm match entry. Please try again.';
}

/**
 * Formats a raw RPC or API error into a clean title, description, full message, and error code.
 */
export function formatJoinError(raw: string | null | undefined, fallbackTitle = 'Could Not Join Match'): ParsedUiError {
  const input = (raw ?? '').trim();
  if (!input) {
    return {
      code: null,
      title: fallbackTitle,
      description: 'Please check your seat, Free Fire UID, and Wallet balance.',
      message: fallbackTitle,
    };
  }

  const { code, detail } = extractCodeAndDetail(input);
  const title = (code && KNOWN_ERROR_TITLES[code]) || fallbackTitle;
  const description = buildDescription(code, detail);

  return {
    code,
    title,
    description,
    message: description ? `${title}: ${description}` : title,
  };
}

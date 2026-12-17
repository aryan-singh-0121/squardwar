import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const VAULT_MFA_COOKIE_NAME = 'arenax_vault_mfa_stepup';
const STEPUP_TTL_MS = 30 * 60 * 1000; // 30 minutes

function getSecret(): string {
  const configured =
    process.env.FFADMIN_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';

  if (configured) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    throw new Error('FFADMIN_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set in production.');
  }

  return 'arenax-local-mfa-stepup-secret';
}

function base32ToBuffer(base32Input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32Input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(base32Secret: string, epochMs = Date.now()): string {
  const key = base32ToBuffer(base32Secret);
  const counter = Math.floor(epochMs / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(counter / 0x1_0000_0000), 0);
  msg.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyBase32TotpCode(
  base32Secret: string | undefined | null,
  candidateCode: string | undefined | null,
  nowMs = Date.now()
): boolean {
  const secret = base32Secret?.trim();
  const cleanCode = candidateCode?.replace(/\D/g, '') ?? '';
  if (!secret || cleanCode.length !== 6) return false;

  for (const stepOffset of [-1, 0, 1]) {
    const expected = generateTotpCode(secret, nowMs + stepOffset * 30_000);
    const a = Buffer.from(cleanCode, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

export function createVaultMfaStepupToken(username: string): string {
  const exp = Date.now() + STEPUP_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sub: 'vault_mfa', username, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyVaultMfaStepupToken(
  token: string | undefined | null,
  expectedUsername?: string
): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      username?: string;
      exp?: number;
    };
    if (parsed.sub !== 'vault_mfa' || !parsed.exp || Date.now() > parsed.exp) return false;
    if (expectedUsername && parsed.username !== expectedUsername) return false;
    return true;
  } catch {
    return false;
  }
}

export async function hasValidVaultMfaStepupCookie(expectedUsername?: string): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(VAULT_MFA_COOKIE_NAME)?.value;
    return verifyVaultMfaStepupToken(token, expectedUsername);
  } catch {
    return false;
  }
}

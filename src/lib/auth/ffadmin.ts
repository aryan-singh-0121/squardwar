/**
 * File: src/lib/auth/ffadmin.ts
 * Kya Kam Hai (Job): Infrastructure library (auth/ffadmin) shared across middleware, APIs & SSR.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FFADMIN_COOKIE_NAME, FFADMIN_STEPUP_COOKIE, verifyFfadminCredentials, getFfadminLockStatus, recordFfadminFailure, clearFfadminFailures (+16 more).
 * RPCs: consume_captcha_nonce_once, revoke_admin_session_jti, is_admin_session_revoked, get_login_lock_status (+2 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import crypto from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

export const FFADMIN_COOKIE_NAME = 'arenax_ffadmin_session';
export const FFADMIN_STEPUP_COOKIE = 'arenax_ffadmin_mfa';
const LOCK_DURATION_MS = 60 * 60 * 1000; // 1 hour
const MAX_ATTEMPTS = 5;

interface AttemptRecord {
  failures: number;
  blockedUntil: number | null;
}

// Global singleton across hot-reloads in Node runtime
const globalForAuth = globalThis as unknown as {
  __ffadminAttempts?: Map<string, AttemptRecord>;
  __ffadminUsedCaptchaNonces?: Map<string, number>;
  __ffadminRevokedJtis?: Map<string, number>;
};

const attemptsMap = globalForAuth.__ffadminAttempts ?? new Map<string, AttemptRecord>();
globalForAuth.__ffadminAttempts = attemptsMap;

const usedNoncesMap = globalForAuth.__ffadminUsedCaptchaNonces ?? new Map<string, number>();
globalForAuth.__ffadminUsedCaptchaNonces = usedNoncesMap;

const revokedJtisMap = globalForAuth.__ffadminRevokedJtis ?? new Map<string, number>();
globalForAuth.__ffadminRevokedJtis = revokedJtisMap;

function getSigningSecret(): string {
  const configured = process.env.FFADMIN_SESSION_SECRET?.trim() ?? '';

  const isPlaceholder =
    !configured ||
    configured === 'change-me-ffadmin-secret' ||
    configured === 'arenax-ffadmin-local-signing-secret-change-in-prod';

  if (process.env.NODE_ENV === 'production' && !process.env.VITEST && isPlaceholder) {
    throw new Error('Dedicated FFADMIN_SESSION_SECRET must be configured in production.');
  }

  return configured || 'arenax-ffadmin-local-signing-secret-change-in-prod';
}

function getExpectedCredentials(): { username: string; password: string; passcode: string } | null {
  const envUser = process.env.FFADMIN_USERNAME?.trim();
  const envPass = process.env.FFADMIN_PASSWORD?.trim();
  const envCode = process.env.FFADMIN_PASSCODE?.trim();

  // Security: strictly require explicitly configured env credentials in ALL environments.
  if (!envUser || !envPass || !envCode) {
    return null;
  }

  return {
    username: envUser,
    password: envPass,
    passcode: envCode,
  };
}

function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyFfadminCredentials(username: string, password: string, passcode: string): boolean {
  const expected = getExpectedCredentials();
  if (!expected) return false;
  return (
    safeEqual(username.trim().toLowerCase(), expected.username.toLowerCase()) &&
    safeEqual(password, expected.password) &&
    safeEqual(passcode.trim(), expected.passcode)
  );
}

export function getFfadminLockStatus(key: string, now = Date.now()): {
  blocked: boolean;
  failures: number;
  remainingAttempts: number;
  blockedUntil: number | null;
  retryAfterSeconds: number;
} {
  const rec = attemptsMap.get(key);
  if (!rec) {
    return {
      blocked: false,
      failures: 0,
      remainingAttempts: MAX_ATTEMPTS,
      blockedUntil: null,
      retryAfterSeconds: 0,
    };
  }

  if (rec.blockedUntil && rec.blockedUntil > now) {
    return {
      blocked: true,
      failures: rec.failures,
      remainingAttempts: 0,
      blockedUntil: rec.blockedUntil,
      retryAfterSeconds: Math.ceil((rec.blockedUntil - now) / 1000),
    };
  }

  // Lock expired -> reset record cleanly
  if (rec.blockedUntil && rec.blockedUntil <= now) {
    attemptsMap.delete(key);
    return {
      blocked: false,
      failures: 0,
      remainingAttempts: MAX_ATTEMPTS,
      blockedUntil: null,
      retryAfterSeconds: 0,
    };
  }

  return {
    blocked: false,
    failures: rec.failures,
    remainingAttempts: Math.max(0, MAX_ATTEMPTS - rec.failures),
    blockedUntil: null,
    retryAfterSeconds: 0,
  };
}

export function recordFfadminFailure(key: string, now = Date.now()) {
  const current = getFfadminLockStatus(key, now);
  if (current.blocked) return current;

  const failures = current.failures + 1;
  const blocked = failures >= MAX_ATTEMPTS;
  const blockedUntil = blocked ? now + LOCK_DURATION_MS : null;

  attemptsMap.set(key, { failures, blockedUntil });

  return {
    blocked,
    failures,
    remainingAttempts: Math.max(0, MAX_ATTEMPTS - failures),
    blockedUntil,
    retryAfterSeconds: blocked ? Math.ceil(LOCK_DURATION_MS / 1000) : 0,
  };
}

export function clearFfadminFailures(key: string) {
  attemptsMap.delete(key);
}

export function createCaptchaChallenge(): { token: string; svgDataUrl: string } {
  const isAdd = crypto.randomInt(0, 2) === 0;
  const a = crypto.randomInt(11, 35);
  const b = isAdd ? crypto.randomInt(3, 19) : crypto.randomInt(2, Math.min(15, a - 1));
  const op = isAdd ? '+' : '−';
  const answer = String(isAdd ? a + b : a - b);

  const nonce = crypto.randomBytes(10).toString('hex');
  const exp = Date.now() + 5 * 60 * 1000;
  const answerHash = crypto.createHmac('sha256', getSigningSecret()).update(`${nonce}:${answer}`).digest('hex');
  const payload = Buffer.from(JSON.stringify({ nonce, exp, answerHash })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="248" height="64" viewBox="0 0 248 64">
    <defs>
      <linearGradient id="capBg" x1="0" y1="0" x2="248" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#090D1A"/>
        <stop offset="55%" stop-color="#0F172A"/>
        <stop offset="100%" stop-color="#191324"/>
      </linearGradient>
      <linearGradient id="capStroke" x1="0" y1="0" x2="248" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.65"/>
        <stop offset="50%" stop-color="#FB923C" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="#22D3EE" stop-opacity="0.55"/>
      </linearGradient>
      <linearGradient id="pillGlow" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1E293B"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="246" height="62" rx="14" fill="url(#capBg)" stroke="url(#capStroke)" stroke-width="1.4"/>
    <path d="M18 0L54 64M86 0L122 64M154 0L190 64M214 0L248 60" stroke="#94A3B8" stroke-opacity="0.06" stroke-width="1"/>
    <circle cx="24" cy="32" r="9" fill="#F59E0B" fill-opacity="0.12" stroke="#F59E0B" stroke-opacity="0.45" stroke-width="1.2"/>
    <path d="M24 26.5L28 29V33.2C28 35.4 26.3 37.3 24 38C21.7 37.3 20 35.4 20 33.2V29L24 26.5Z" fill="#FBBF24" fill-opacity="0.85"/>
    <rect x="46" y="13" width="48" height="38" rx="10" fill="url(#pillGlow)" stroke="#F59E0B" stroke-opacity="0.45" stroke-width="1.2"/>
    <text x="70" y="39" text-anchor="middle" fill="#FEF3C7" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="800" font-size="22">${a}</text>
    <circle cx="110" cy="32" r="11" fill="#F43F5E" fill-opacity="0.16" stroke="#FB7185" stroke-opacity="0.45" stroke-width="1"/>
    <text x="110" y="39" text-anchor="middle" fill="#FDA4AF" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="900" font-size="20">${op}</text>
    <rect x="126" y="13" width="48" height="38" rx="10" fill="url(#pillGlow)" stroke="#FB923C" stroke-opacity="0.45" stroke-width="1.2"/>
    <text x="150" y="39" text-anchor="middle" fill="#FCD34D" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="800" font-size="22">${b}</text>
    <text x="188" y="39" text-anchor="middle" fill="#94A3B8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="800" font-size="20">=</text>
    <rect x="200" y="13" width="34" height="38" rx="10" fill="#0C192C" stroke="#22D3EE" stroke-opacity="0.6" stroke-width="1.3"/>
    <text x="217" y="39" text-anchor="middle" fill="#22D3EE" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-weight="900" font-size="21">?</text>
  </svg>`;

  return {
    token: `${payload}.${sig}`,
    svgDataUrl: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  };
}

export async function verifyCaptchaChallenge(token: string, userAnswer: string): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return false;

  let parsed: { nonce: string; exp: number; answerHash: string };
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return false;
  }

  const now = Date.now();
  if (!parsed.nonce || !parsed.exp || now > parsed.exp) return false;

  // Same-isolate fast replay guard + expired eviction
  for (const [k, exp] of usedNoncesMap.entries()) {
    if (exp < now) usedNoncesMap.delete(k);
  }
  if (usedNoncesMap.has(parsed.nonce)) return false;
  usedNoncesMap.set(parsed.nonce, parsed.exp);

  // Distributed atomic one-time nonce consumption across all serverless isolates via Postgres
  const serviceClient = process.env.VITEST ? null : createServiceRoleSupabaseClient();
  if (serviceClient) {
    try {
      const nonceHash = crypto.createHash('sha256').update(parsed.nonce).digest('hex');
      const { data: firstUse, error } = await serviceClient.rpc('consume_captcha_nonce_once', {
        p_nonce_hash: nonceHash,
        p_expires_at: new Date(parsed.exp).toISOString(),
      });
      if (error || firstUse !== true) {
        return false;
      }
    } catch {
      return false;
    }
  } else if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    return false;
  }

  const candidateHash = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${parsed.nonce}:${userAnswer.trim().toUpperCase()}`)
    .digest('hex');

  return safeEqual(candidateHash, parsed.answerHash);
}

export type FfadminSessionRole = 'super_admin' | 'staff_admin';

export interface FfadminSessionOptions {
  role?: FfadminSessionRole;
  staffId?: string;
  fixedEmail?: string;
  userAgent?: string | null;
}

function computeUserAgentHash(userAgent: string | null | undefined): string | null {
  const normalized = userAgent?.trim().toLowerCase().slice(0, 256);
  if (!normalized) return null;
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`ua:${normalized}`)
    .digest('hex')
    .slice(0, 16);
}

export function createFfadminSessionToken(username: string, options: FfadminSessionOptions = {}): string {
  const exp = Date.now() + 8 * 60 * 60 * 1000; // 8 hours
  const role: FfadminSessionRole = options.role === 'staff_admin' ? 'staff_admin' : 'super_admin';
  const jti = crypto.randomUUID();
  const uaHash = computeUserAgentHash(options.userAgent);
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'ffadmin',
      username,
      role,
      jti,
      ...(uaHash ? { uaHash } : {}),
      ...(options.staffId ? { staffId: options.staffId } : {}),
      ...(options.fixedEmail ? { fixedEmail: options.fixedEmail } : {}),
      exp,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyFfadminSessionToken(
  token: string | undefined | null,
  options?: { userAgent?: string | null }
): {
  valid: boolean;
  username?: string;
  role?: FfadminSessionRole;
  staffId?: string;
  fixedEmail?: string;
  jti?: string;
  uaHash?: string;
  exp?: number;
} {
  if (!token) return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return { valid: false };

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      username?: string;
      role?: FfadminSessionRole;
      staffId?: string;
      fixedEmail?: string;
      jti?: string;
      uaHash?: string;
      exp?: number;
    };
    const now = Date.now();
    if (parsed.sub !== 'ffadmin' || !parsed.exp || now > parsed.exp) {
      return { valid: false };
    }
    if (parsed.jti) {
      const jtiHash = hashAdminSessionJti(parsed.jti);
      const revokedExp = revokedJtisMap.get(jtiHash) ?? revokedJtisMap.get(parsed.jti);
      if (revokedExp && revokedExp > now) {
        return { valid: false };
      }
    }
    if (parsed.uaHash && options?.userAgent !== undefined) {
      const expectedUaHash = computeUserAgentHash(options.userAgent);
      if (!expectedUaHash || !safeEqual(parsed.uaHash, expectedUaHash)) {
        return { valid: false };
      }
    }
    return {
      valid: true,
      username: parsed.username,
      role: parsed.role === 'staff_admin' ? 'staff_admin' : 'super_admin',
      staffId: parsed.staffId,
      fixedEmail: parsed.fixedEmail,
      jti: parsed.jti,
      uaHash: parsed.uaHash,
      exp: parsed.exp,
    };
  } catch {
    return { valid: false };
  }
}

export function hashAdminSessionJti(jti: string): string {
  return crypto.createHash('sha256').update(jti).digest('hex');
}

export async function revokeFfadminSession(token: string | null | undefined): Promise<void> {
  const parsed = verifyFfadminSessionToken(token);
  if (!parsed.valid || !parsed.jti || !parsed.exp) return;

  const jtiHash = hashAdminSessionJti(parsed.jti);
  const now = Date.now();
  for (const [k, exp] of revokedJtisMap.entries()) {
    if (exp <= now) revokedJtisMap.delete(k);
  }
  revokedJtisMap.set(jtiHash, parsed.exp);

  const serviceClient = process.env.VITEST ? null : createServiceRoleSupabaseClient();
  if (serviceClient) {
    try {
      await serviceClient.rpc('revoke_admin_session_jti', {
        p_jti_hash: jtiHash,
        p_expires_at: new Date(parsed.exp).toISOString(),
      });
    } catch {
      // Non-fatal: cookie is deleted client-side & jtiHash stays cached in local isolate
    }
  }
}

export async function isFfadminSessionRevoked(jti: string | undefined | null): Promise<boolean> {
  if (!jti) return false;
  const jtiHash = hashAdminSessionJti(jti);
  const now = Date.now();
  const cachedExp = revokedJtisMap.get(jtiHash);
  if (cachedExp && cachedExp > now) {
    return true;
  }

  const serviceClient = process.env.VITEST ? null : createServiceRoleSupabaseClient();
  if (serviceClient) {
    try {
      const { data, error } = await serviceClient.rpc('is_admin_session_revoked', {
        p_jti_hash: jtiHash,
      });
      if (!error && data === true) {
        revokedJtisMap.set(jtiHash, now + 8 * 60 * 60 * 1000);
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Buffer {
  const cleaned = input.replace(/[\s=-]+/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

export function verifyFfadminTotpCode(
  secretBase32: string | undefined | null,
  rawCode: string | undefined | null,
  nowMs = Date.now()
): boolean {
  const secretStr = secretBase32?.trim();
  const code = rawCode?.replace(/\s+/g, '') ?? '';
  if (!secretStr || !/^\d{6}$/.test(code)) return false;

  const key = decodeBase32(secretStr);
  if (key.length < 10) return false;

  const currentStep = Math.floor(nowMs / 1000 / 30);
  for (const offset of [-1, 0, 1]) {
    const counter = currentStep + offset;
    if (counter < 0) continue;
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    const offsetByte = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[offsetByte] & 0x7f) << 24) |
      ((hmac[offsetByte + 1] & 0xff) << 16) |
      ((hmac[offsetByte + 2] & 0xff) << 8) |
      (hmac[offsetByte + 3] & 0xff);
    const otp = String(binary % 1_000_000).padStart(6, '0');
    if (safeEqual(code, otp)) {
      return true;
    }
  }
  return false;
}

export function isVaultTotpEnforced(): boolean {
  return process.env.ADMIN_ENFORCE_VAULT_TOTP === 'true';
}

export function createFfadminStepUpToken(username: string, userAgent?: string | null): string {
  const exp = Date.now() + 30 * 60 * 1000; // 30 minutes step-up window
  const uaHash = computeUserAgentHash(userAgent);
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'ffadmin_mfa',
      username,
      ...(uaHash ? { uaHash } : {}),
      exp,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyFfadminStepUpToken(
  token: string | undefined | null,
  expectedUsername: string,
  userAgent?: string | null
): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      username?: string;
      uaHash?: string;
      exp?: number;
    };
    if (parsed.sub !== 'ffadmin_mfa' || !parsed.exp || Date.now() > parsed.exp) {
      return false;
    }
    if ((parsed.username ?? '').toLowerCase() !== expectedUsername.toLowerCase()) {
      return false;
    }
    if (parsed.uaHash && userAgent !== undefined) {
      const expectedUaHash = computeUserAgentHash(userAgent);
      if (!expectedUaHash || !safeEqual(parsed.uaHash, expectedUaHash)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function getFfadminSessionFromCookies(): Promise<ReturnType<typeof verifyFfadminSessionToken>> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(FFADMIN_COOKIE_NAME)?.value;
    let userAgent: string | null | undefined = undefined;
    try {
      const hdrs = await headers();
      userAgent = hdrs.get('user-agent');
    } catch {
      userAgent = undefined;
    }
    return verifyFfadminSessionToken(token, { userAgent });
  } catch {
    return { valid: false };
  }
}

function mapLockRpcResult(
  data: unknown,
  fallback: { failures: number; remainingAttempts: number }
) {
  const res = data as {
    blocked?: boolean;
    failures?: number;
    remaining_attempts?: number;
    retry_after_seconds?: number;
  };
  const retrySecs = Number(res.retry_after_seconds ?? 0);
  return {
    blocked: Boolean(res.blocked),
    failures: Number(res.failures ?? fallback.failures),
    remainingAttempts: Number(res.remaining_attempts ?? fallback.remainingAttempts),
    blockedUntil: res.blocked ? Date.now() + retrySecs * 1000 : null,
    retryAfterSeconds: retrySecs,
  };
}

export async function getSharedLoginLockStatus(key: string) {
  const serviceClient = process.env.VITEST ? null : createServiceRoleSupabaseClient();
  if (serviceClient) {
    try {
      const { data, error } = await serviceClient.rpc('get_login_lock_status', { p_key: key });
      if (!error && data && typeof data === 'object') {
        return mapLockRpcResult(data, { failures: 0, remainingAttempts: MAX_ATTEMPTS });
      }
    } catch {
      // Fall back to in-memory lock status
    }
  }
  return getFfadminLockStatus(key);
}

export async function recordSharedLoginFailure(key: string) {
  const mem = recordFfadminFailure(key);
  const serviceClient = process.env.VITEST ? null : createServiceRoleSupabaseClient();
  if (serviceClient) {
    try {
      const { data, error } = await serviceClient.rpc('record_login_failure', { p_key: key });
      if (!error && data && typeof data === 'object') {
        return mapLockRpcResult(data, mem);
      }
    } catch {
      // Fall back to memory result
    }
  }
  return mem;
}

export async function clearSharedLoginFailures(keys: string[]) {
  for (const key of keys) {
    clearFfadminFailures(key);
  }
  const serviceClient = process.env.VITEST ? null : createServiceRoleSupabaseClient();
  if (serviceClient) {
    try {
      await serviceClient.rpc('clear_login_failures', { p_keys: keys });
    } catch {
      // Ignore cleanup errors
    }
  }
}

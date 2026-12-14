import type { SupabaseClient } from '@supabase/supabase-js';

export function buildBaseUsernameFromName(fullName: string): string {
  const ascii = fullName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  const trimmed = ascii.slice(0, 22).replace(/_+$/g, '');
  if (trimmed.length >= 3) return trimmed;
  return 'player';
}

export async function allocateUniqueUsername(
  db: SupabaseClient,
  fullName: string,
  excludeUserId?: string
): Promise<string> {
  const base = buildBaseUsernameFromName(fullName);
  const { data } = await db
    .from('profiles')
    .select('id, username')
    .ilike('username', `${base}%`)
    .limit(100);

  const taken = new Set(
    (data ?? [])
      .filter((row) => !excludeUserId || row.id !== excludeUserId)
      .map((row) => String(row.username ?? '').toLowerCase())
  );

  if (!taken.has(base)) return base;

  for (let i = 1; i <= 25; i += 1) {
    const candidate = `${base.slice(0, 24)}_${i}`;
    if (!taken.has(candidate)) return candidate;
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const candidate = `${base.slice(0, 20)}_${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }

  return `${base.slice(0, 16)}_${Date.now().toString(36).slice(-5)}`;
}

export function normalizePhoneNumberInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return null;
  if (/^[6-9][0-9]{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9][0-9]{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+[1-9][0-9]{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

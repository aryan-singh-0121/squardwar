const FREEFIRE_REGIONS = [
  'IND',
  'BD',
  'SG',
  'BR',
  'ID',
  'TH',
  'VN',
  'TW',
  'EU',
  'ME',
  'SAC',
  'NA',
] as const;

export type FreeFireRegion = (typeof FREEFIRE_REGIONS)[number];

export function sanitizeFreeFireUid(input: string | null | undefined): string {
  return String(input ?? '').replace(/\D/g, '').slice(0, 15);
}

export function isValidFreeFireUid(uid: string): boolean {
  return /^\d{8,15}$/.test(uid);
}

export function normalizeFreeFireRegion(region: string | null | undefined): FreeFireRegion {
  const upper = String(region ?? 'IND').trim().toUpperCase();
  if ((FREEFIRE_REGIONS as readonly string[]).includes(upper)) {
    return upper as FreeFireRegion;
  }
  return 'IND';
}

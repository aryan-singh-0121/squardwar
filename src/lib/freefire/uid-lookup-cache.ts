/**
 * File: src/lib/freefire/uid-lookup-cache.ts
 * Kya Kam Hai (Job): Infrastructure library (freefire/uid-lookup-cache) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: PersistentUidCacheRecord, getFreeFireUidCacheFilePath, readPersistentUidCache, writePersistentUidCache, clearPersistentUidCacheForTests, resetPersistentUidCacheMemoryOnlyForTests.
 * Dependencies: node:fs, node:os, node:path.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface PersistentUidCacheRecord<T> {
  expiresAt: number;
  cachedAt: number;
  value: T;
}

interface PersistentUidCacheFile<T> {
  version: 1;
  entries: Record<string, PersistentUidCacheRecord<T>>;
}

const MAX_PERSISTENT_UID_CACHE_ENTRIES = 2000;

let cachedFilePath = '';
let cachedFileMtimeMs = -1;
const hydratedEntries = new Map<string, PersistentUidCacheRecord<unknown>>();
let writeQueue: Promise<void> = Promise.resolve();

/**
 * Resolves the persistent Free Fire UID lookup cache file path.
 * Uses `FREEFIRE_CACHE_FILE` when explicitly configured (or in tests),
 * isolated worker paths under Vitest, and writable `os.tmpdir()` otherwise.
 */
export function getFreeFireUidCacheFilePath(): string {
  const explicitFile = process.env.FREEFIRE_CACHE_FILE?.trim();
  if (explicitFile) {
    return path.resolve(explicitFile);
  }
  if (process.env.VITEST) {
    const workerId = process.env.VITEST_POOL_ID?.trim() || String(process.pid);
    return path.join(os.tmpdir(), `squadwar-ff-uid-cache-vitest-${workerId}.json`);
  }
  const cacheDir = process.env.FREEFIRE_CACHE_DIR?.trim() || os.tmpdir();
  return path.join(cacheDir, 'squadwar-ff-uid-cache.json');
}

function hydrateFromDiskIfNeeded(filePath: string): void {
  if (cachedFilePath !== filePath) {
    cachedFilePath = filePath;
    cachedFileMtimeMs = -1;
    hydratedEntries.clear();
  }

  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
      return;
    }
    const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
    if (stat.mtimeMs === cachedFileMtimeMs) {
      return;
    }
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ filePath, 'utf8');
    if (!raw.trim()) {
      cachedFileMtimeMs = stat.mtimeMs;
      return;
    }
    const parsed = JSON.parse(raw) as Partial<PersistentUidCacheFile<unknown>> | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.entries || typeof parsed.entries !== 'object') {
      cachedFileMtimeMs = stat.mtimeMs;
      return;
    }

    const now = Date.now();
    hydratedEntries.clear();
    for (const [key, entry] of Object.entries(parsed.entries)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof entry.expiresAt === 'number' &&
        entry.expiresAt > now &&
        entry.value !== undefined
      ) {
        hydratedEntries.set(key, {
          expiresAt: entry.expiresAt,
          cachedAt: typeof entry.cachedAt === 'number' ? entry.cachedAt : now,
          value: entry.value,
        });
      }
    }
    cachedFileMtimeMs = stat.mtimeMs;
  } catch {
    // Ignore malformed or inaccessible cache file; live lookups will rebuild it.
  }
}

function buildPrunedEntriesObject(now: number): Record<string, PersistentUidCacheRecord<unknown>> {
  for (const [key, entry] of hydratedEntries.entries()) {
    if (entry.expiresAt <= now) {
      hydratedEntries.delete(key);
    }
  }

  if (hydratedEntries.size > MAX_PERSISTENT_UID_CACHE_ENTRIES) {
    const oldestFirst = Array.from(hydratedEntries.entries()).sort(
      (a, b) => a[1].cachedAt - b[1].cachedAt
    );
    const excess = hydratedEntries.size - MAX_PERSISTENT_UID_CACHE_ENTRIES;
    for (let i = 0; i < excess; i += 1) {
      const target = oldestFirst[i];
      if (target) hydratedEntries.delete(target[0]);
    }
  }

  const out: Record<string, PersistentUidCacheRecord<unknown>> = {};
  for (const [key, entry] of hydratedEntries.entries()) {
    out[key] = entry;
  }
  return out;
}

export function readPersistentUidCache<T>(cacheKey: string): PersistentUidCacheRecord<T> | null {
  const filePath = getFreeFireUidCacheFilePath();
  hydrateFromDiskIfNeeded(filePath);
  const entry = hydratedEntries.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    hydratedEntries.delete(cacheKey);
    return null;
  }
  return entry as PersistentUidCacheRecord<T>;
}

export function writePersistentUidCache<T>(
  cacheKey: string,
  value: T,
  ttlMs: number
): Promise<void> {
  const now = Date.now();
  const filePath = getFreeFireUidCacheFilePath();
  hydrateFromDiskIfNeeded(filePath);

  hydratedEntries.set(cacheKey, {
    expiresAt: now + Math.max(1000, ttlMs),
    cachedAt: now,
    value,
  });

  const payloadObj: PersistentUidCacheFile<unknown> = {
    version: 1,
    entries: buildPrunedEntriesObject(now),
  };

  writeQueue = writeQueue
    .then(async () => {
      const dir = path.dirname(filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpPath = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(payloadObj), 'utf8');
      await fs.promises.rename(tmpPath, filePath);
      try {
        cachedFileMtimeMs = fs.statSync(/*turbopackIgnore: true*/ filePath).mtimeMs;
      } catch {
        // Ignore stat error after rename
      }
    })
    .catch(() => {
      // Never crash request handling if disk storage is read-only or unavailable.
    });

  return writeQueue;
}

/**
 * Resets hydrated persistent cache state in tests. Only removes the file when
 * running under Vitest so production cache files are never deleted accidentally.
 */
export function clearPersistentUidCacheForTests(): void {
  hydratedEntries.clear();
  cachedFileMtimeMs = -1;
  if (!process.env.VITEST) {
    cachedFilePath = '';
    return;
  }
  const target = cachedFilePath || getFreeFireUidCacheFilePath();
  cachedFilePath = '';
  try {
    if (target && fs.existsSync(/*turbopackIgnore: true*/ target)) {
      fs.unlinkSync(/*turbopackIgnore: true*/ target);
    }
  } catch {
    // Ignore cleanup errors during tests
  }
}

export function resetPersistentUidCacheMemoryOnlyForTests(): void {
  hydratedEntries.clear();
  cachedFileMtimeMs = -1;
  cachedFilePath = '';
}

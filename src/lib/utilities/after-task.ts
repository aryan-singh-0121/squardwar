/**
 * File: src/lib/utilities/after-task.ts
 * Kya Kam Hai (Job): Infrastructure library (utilities/after-task) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: scheduleBackgroundTask.
 * Dependencies: next/server.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { after } from 'next/server';

/**
 * Schedules non-critical post-response work (push notifications, analytics, async side-effects)
 * using Next.js `after()` so the HTTP response returns immediately, with a safe fallback when
 * invoked outside a Next.js request context (e.g. unit tests).
 */
export function scheduleBackgroundTask(task: () => Promise<unknown> | unknown): void {
  const runSafe = async () => {
    try {
      await task();
    } catch {
      // Best-effort post-response background task
    }
  };

  try {
    after(runSafe);
  } catch {
    void Promise.resolve().then(runSafe);
  }
}

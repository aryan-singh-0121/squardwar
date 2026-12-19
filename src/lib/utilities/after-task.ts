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

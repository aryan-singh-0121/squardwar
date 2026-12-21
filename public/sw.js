/**
 * File: public/sw.js
 * Purpose: Progressive Web App Service Worker handling static asset caching, 10-day cleanup & private route bypass.
 * Declarations: CACHE_NAME, CACHE_TTL_MS, CACHE_META_PATH, SAFE_STATIC_ASSETS, NEVER_CACHE_PREFIXES, en...
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Registered in browser by PwaRegister; excludes /api, /auth, /dashboard & /admin from cache.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

const CACHE_NAME = 'arenax-public-v7';
const CACHE_TTL_MS = 10 * 24 * 60 * 60 * 1000; // Auto-clear cached assets every 10 days
const CACHE_META_PATH = '/__sw_cache_epoch__';
const SAFE_STATIC_ASSETS = [
  '/offline',
  '/logo/arenax-logo.svg',
  '/icons/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/images/hero-arena.svg',
];

const NEVER_CACHE_PREFIXES = [
  '/api/',
  '/auth/',
  '/en/dashboard',
  '/hi/dashboard',
  '/en/admin',
  '/hi/admin',
  '/admin',
  '/en/ffadmin',
  '/hi/ffadmin',
  '/ffadmin',
  '/en/mfa',
  '/hi/mfa',
];

async function ensureFreshCacheEpoch() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const metaRes = await cache.match(CACHE_META_PATH);
    if (metaRes) {
      const createdAt = Number(await metaRes.text());
      if (Number.isFinite(createdAt) && Date.now() - createdAt >= CACHE_TTL_MS) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
        const fresh = await caches.open(CACHE_NAME);
        await fresh.addAll(SAFE_STATIC_ASSETS);
        await fresh.put(CACHE_META_PATH, new Response(String(Date.now())));
        return;
      }
      return;
    }
    await cache.put(CACHE_META_PATH, new Response(String(Date.now())));
  } catch {
    // Ignore transient SW CacheStorage errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(SAFE_STATIC_ASSETS);
      await cache.put(CACHE_META_PATH, new Response(String(Date.now())));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => ensureFreshCacheEpoch())
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache private, authenticated, admin, API, or room-credential routes
  if (NEVER_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Only serve cached fallback for navigations when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/offline'))
    );
    return;
  }

  // Cache-first strictly for whitelisted static visual assets
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/logo/') ||
    url.pathname.startsWith('/images/')
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  const payload = event.data.json();
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Squad War Alert', {
      body: payload.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url || '/en/dashboard/notifications' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/en/dashboard/notifications';
  event.waitUntil(self.clients.openWindow(targetUrl));
});

const VERSION = 'mk-pwa-v7';
const STATIC_CACHE = `mk-static-${VERSION}`;
const RUNTIME_CACHE = `mk-runtime-${VERSION}`;
const APP_SHELL = [
  './',
  './index.html',
  './dashboard.html',
  './diary.html',
  './history.html',
  './scanner.html',
  './ai-coach.html',
  './water.html',
  './settings.html',
  './profile.html',
  './pricing.html',
  './wallet.html',
  './affiliate.html',
  './recipe-builder.html',
  './results.html',
  './login.html',
  './signup.html',
  './offline.html',
  './manifest.webmanifest',
  './css/luxury-app.css',
  './js/app.js',
  './js/auth.js',
  './js/config.js',
  './js/dashboard.js',
  './js/diary.js',
  './js/history.js',
  './js/history-page.js',
  './js/nutrition.js',
  './js/nutrition-insights.js',
  './js/recipes.js',
  './js/recipe-builder.js',
  './js/scanner.js',
  './js/settings.js',
  './js/profile.js',
  './js/water-tracker.js',
  './js/water-tracker-ui.js',
  './js/water-page.js',
  './js/ai-coach.js',
  './js/plan-gate.js',
  './js/subscription.js',
  './js/pricing.js',
  './js/wallet.js',
  './js/wallet-page.js',
  './js/affiliate.js',
  './js/affiliate-page.js',
  './js/admin.js',
  './js/results.js',
  './js/luxury-shell.js',
  './js/i18n.js',
  './js/pay-timer-bar.js',
  './js/pwa.js',
  './js/reminders.js',
  './js/push.js',
  './js/payment-accounts.js',
  './MeraKhana%20AI%20Healthy%20Scan%20Logo.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE);
    await cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => ![STATIC_CACHE, RUNTIME_CACHE].includes(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isApi(reqUrl) { return reqUrl.pathname.startsWith('/api/'); }
function isStaticAsset(req) {
  if (['style', 'script', 'image', 'font', 'manifest'].includes(req.destination)) return true;
  return /\.(?:css|js|mjs|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|otf|webmanifest)$/i.test(new URL(req.url).pathname);
}

async function cacheFirst(req) {
  const cached = await caches.match(req, { ignoreSearch: true });
  if (cached) return cached;
  const res = await fetch(req);
  if (res && res.ok) {
    const cache = await caches.open(RUNTIME_CACHE);
    cache.put(req, res.clone());
  }
  return res;
}

async function networkFirstPage(req) {
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    const cached = await caches.match(req, { ignoreSearch: true }) || await caches.match('./offline.html');
    return cached || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });
  const fetchPromise = fetch(req).then((res) => {
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  return cached || fetchPromise || fetch(req);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isApi(url)) return; // never cache API

  if (req.mode === 'navigate') {
    event.respondWith(networkFirstPage(req));
    return;
  }
  if (isStaticAsset(req)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
  event.respondWith(cacheFirst(req));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || 'MeraKhana AI';
  const options = {
    body: data.body || '',
    icon: data.icon || './assets/icons/icon-192.png',
    badge: data.badge || './assets/icons/icon-192.png',
    tag: data.tag || `mk-${Date.now()}`,
    renotify: Boolean(data.renotify),
    data: { url: data.url || './dashboard.html', ...(data.data || {}) },
    actions: data.actions || [],
    vibrate: data.vibrate || [120, 60, 120],
    requireInteraction: Boolean(data.requireInteraction)
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const action = event.action || 'open';
  let url = data.url || './dashboard.html';
  if (action === 'open-water') url = './water.html';
  if (action === 'open-diary') url = data.diaryUrl || './diary.html';
  if (action === 'open-scan') url = './scanner.html?autocamera=1';
  event.waitUntil((async () => {
    const allClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of allClients) {
      if ('focus' in client) {
        try { if (client.url !== url && 'navigate' in client) await client.navigate(url); } catch {}
        return client.focus();
      }
    }
    if (clients.openWindow) return clients.openWindow(url);
  })());
});



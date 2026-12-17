const CACHE_NAME = 'animoa-v3.17.4-user-app';

const CORE = [
  '/',
  '/index.html',
  '/styles.css',
  '/landing-compact.css',
  '/questionnaire.html',
  '/supabase-config.js',
  '/i18n.js',
  '/funnel.js',
  '/auth.js',
  '/questionnaire.js',
  '/cloud.js',
  '/usage.js',
  '/app.js',
  '/analytics-loader.js',
  '/site.webmanifest',
  '/assets/animoa-logo-official.png',
  '/assets/animoa-wordmark-official.png',
  '/assets/animoa-icon-official.png',
  '/assets/animoa-icon-64.png',
  '/assets/apple-touch-icon.png',
  '/assets/animoa-icon-192.png',
  '/assets/animoa-icon-512.png',
  '/assets/animoa-background-light.webp',
  '/assets/animoa-background-dark.webp',
  '/assets/pet-placeholder.svg'
];

const ALWAYS_REFRESH = new Set([
  '/index.html',
  '/styles.css',
  '/landing-compact.css',
  '/questionnaire.html',
  '/supabase-config.js',
  '/i18n.js',
  '/funnel.js',
  '/auth.js',
  '/questionnaire.js',
  '/cloud.js',
  '/usage.js',
  '/app.js',
  '/analytics-loader.js',
  '/site.webmanifest'
]);

async function storeResponse(request, response) {
  if (!response?.ok || response.status === 206) return;
  try { const cache = await caches.open(CACHE_NAME); await cache.put(request, response.clone()); }
  catch { /* Do not replace a successful network response with an offline error. */ }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('animoa-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Public SEO guides are network pages, not offline app routes.
  if (/^\/(?:carnet-sante-animal|chien|chat)(?:\/index\.html|\/)?$/.test(url.pathname) || url.pathname === '/guides.css') return;

  const isNavigation = request.mode === 'navigate';
  if (!isNavigation && !CORE.includes(url.pathname)) return;
  const mustRefresh = isNavigation || ALWAYS_REFRESH.has(url.pathname);

  if (mustRefresh) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then(async (response) => {
          await storeResponse(request, response);
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(request) || (CORE.includes(url.pathname) ? await cache.match(url.pathname) : null);
          if (cached) return cached;
          if (isNavigation) return (await cache.match('/index.html')) || Response.error();
          return Response.error();
        })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => (await cache.match(request)) || (await cache.match(url.pathname))).then(async (cached) => {
      if (cached) return cached;

      const response = await fetch(request);
      await storeResponse(request, response);
      return response;
    })
  );
});


self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = { body: event.data?.text?.() || '' }; }
  const title = payload.title || 'Animoa 🐾';
  const options = {
    body: payload.body || 'Un rappel important vous attend dans Animoa.',
    icon: payload.icon || '/assets/animoa-icon-192.png',
    badge: payload.badge || '/assets/animoa-icon-64.png',
    tag: payload.tag || 'animoa-notification',
    renotify: Boolean(payload.renotify),
    requireInteraction: Boolean(payload.requireInteraction),
    data: { url: payload.url || '/', recordId: payload.recordId || '', kind: payload.kind || '' },
    actions: Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : []
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const destination = target.origin === self.location.origin ? target.href : self.location.origin + '/';
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.navigate(destination);
        return client.focus();
      }
    }
    return self.clients.openWindow(destination);
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach((client) => client.postMessage({ type: 'ANIMOA_PUSH_SUBSCRIPTION_CHANGED' }));
  })());
});

const CACHE_NAME = 'ella-cloud-v6';
const ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    })
  );
  // Force the waiting service worker to become active immediately
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => {
      // Force all active client tabs to immediately start using this new service worker version
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', (event) => {
  // Only intercept GET HTTP/HTTPS requests
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith('http')) return;
  
  // Do not intercept external API calls to avoid CORS/Response TypeError masking
  if (event.request.url.includes('/api/')) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // If we got a valid response, clone and cache it
        if (response && response.status === 200 && response.type === 'basic') {
          const responseCopy = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseCopy);
          });
        }
        return response;
      })
      .catch(() => {
        // Fallback to cache if network is unavailable
        return caches.match(event.request);
      })
  );
});

// Background Push Event Listener
self.addEventListener('push', (event) => {
  let data = { title: 'E.L.L.A. Emergency Alert', body: 'Anomalous biometrics detected.' };
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: 'E.L.L.A. Emergency Alert', body: event.data.text() };
    }
  }
  const options = {
    body: data.body,
    icon: '/icon-512.png',
    vibrate: [200, 100, 200],
    badge: '/icon.svg',
    tag: 'ella-emergency-alert',
    renotify: true
  };
  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Notification Tap Interaction (Launch or Focus App Window)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === '/' && 'focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow('/');
    })
  );
});


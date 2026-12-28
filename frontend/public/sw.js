// Minimal service worker for PWA installability only.
// Does NOT cache any pages, assets, or API responses.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Intentionally empty: let the browser handle every request directly from network.
});

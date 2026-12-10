// GitHub Pages cannot set isolation response headers. Control only same-origin
// documents and worker scripts; never cache, intercept auth, or proxy requests.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (new URL(request.url).origin !== self.location.origin ||
    (request.mode !== 'navigate' && request.destination !== 'worker' && request.destination !== 'sharedworker')) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.type === 'opaqueredirect' || response.type === 'opaque') return response;
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }));
});

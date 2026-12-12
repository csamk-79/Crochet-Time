// My Crochet service worker v2: makes the app installable and receives links/PDFs shared from other apps
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const cache = await caches.open('crochet-share');
      const info = { title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', pdfName: '' };
      const file = form.get('pdf');
      if (file && typeof file !== 'string' && file.size) {
        await cache.put('shared-pdf', new Response(file, { headers: { 'Content-Type': 'application/pdf' } }));
        info.pdfName = file.name || 'pattern.pdf';
      }
      await cache.put('shared-info', new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } }));
      return Response.redirect(self.registration.scope + '#share', 303);
    })());
  }
});

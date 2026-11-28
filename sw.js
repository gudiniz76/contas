// Guarda os arquivos do app no celular para abrir sem internet.
// Ao mudar o app, aumente o número da versão abaixo.
const CACHE = 'contas-casa-v1';
const ARQUIVOS = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(chaves => Promise.all(chaves.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Abre na hora com o que está guardado e, por trás, busca a versão nova
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const guardado = await cache.match(e.request, { ignoreSearch: true });
      const daRede = fetch(e.request)
        .then(resp => { if (resp.ok) cache.put(e.request, resp.clone()); return resp; })
        .catch(() => guardado);
      return guardado || daRede;
    })
  );
});

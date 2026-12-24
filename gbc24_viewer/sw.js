// オフラインでも開けるように、ページの部品を取っておく。
// 新しい版を出したら VERSION を変える (古い部品を捨てて入れ直す)
const VERSION = 'gbc24viewer-web-1.3.3-r1';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/icon.svg',
  'fonts/NotoJP-Regular.woff2', 'fonts/NotoJP-Bold.woff2',
  'js/app.js', 'js/comm.js', 'js/geom.js', 'js/hid.js', 'js/hub.js', 'js/keynames.js', 'js/labels.js', 'js/model.js',
  'js/proto.js', 'js/ticker.js', 'js/txt.js', 'js/view.js', 'LICENSE.txt', 'THIRD-PARTY-NOTICES.txt', 'fonts/OFL.txt'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// まずネットから取り、つながらないときは取っておいた物を使う (更新がすぐ届くように)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

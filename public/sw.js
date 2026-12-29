// 오프라인 실행용. 앱 파일은 최신본을 먼저 받고, 느리거나 끊기면 저장본을 씁니다.
const CACHE = 'todo-note-v1';
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const SHELL = ['./', 'style.css', 'theme.js', 'app.js', 'logic.js', 'store.js', 'cloud.js', 'vault.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
const LIBS = ['app', 'auth', 'firestore'].map(n => `${SDK}/firebase-${n}.js`);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([...SHELL, ...LIBS])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.href.startsWith(SDK)) { e.respondWith(caches.match(e.request.url).then(r => r || fetch(e.request))); return; }
  if (url.origin !== location.origin || url.pathname.startsWith('/__/')) return;
  e.respondWith(fresh(e.request));
});
async function fresh(req) {
  const cache = await caches.open(CACHE);
  const key = req.mode === 'navigate' ? './' : req;
  const net = fetch(req.url, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(key, r.clone()); return r; });
  const slow = new Promise(ok => setTimeout(ok, 3000));
  const first = await Promise.race([net, slow]).catch(() => null);
  return first || (await cache.match(key)) || net;
}

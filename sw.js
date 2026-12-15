/* sw.js — 仙境傭兵團的 Service Worker（v0.2.22.2）
 * 讓網頁版可以「安裝」成 App，並在玩過一次後離線也能開。
 * 策略：程式（html/js/css/json）先走網路、失敗才用快取，所以更新照常生效（version.js 的更新倒數不受影響）；
 *       圖片、音效、音樂先用快取，沒有才下載並存起來（玩到哪存到哪，不會一次下載全部 40MB）。
 */
const CODE = 'ro-colony-code-v1', ASSET = 'ro-colony-asset-v1';
const CORE = ['./', './index.html', './style.css', './game.js', './hub.js', './login_scene.js', './touch.js', './account.js', './data.js', './doll.js', './hairpal.js', './hatitems.js', './ro_sprite.js', './world3d.js', './world3d_assets.js', './hubnpc.js', './disclaimer.js', './changelog.js', './version.js', './lib/three.min.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CODE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CODE && k !== ASSET).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  const isCode = /\.(html?|js|css|json|webmanifest)$/i.test(url.pathname) || url.pathname.endsWith('/');
  if (isCode) {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const k = new Request(url.origin + url.pathname); caches.open(CODE).then(c => c.put(k, r.clone())); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
  } else {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {
      if (r.ok && r.status === 200) { const cl = r.clone(); caches.open(ASSET).then(c => c.put(req, cl)); }
      return r;
    })));
  }
});

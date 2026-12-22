// Service Worker cho MyFin (PWA)
// - File của app (index.html, icon, manifest, font): "network-first" -> luôn lấy bản mới nhất khi có mạng,
//   mất mạng thì mở bằng bản đã lưu => app mở nhanh & vẫn chạy offline.
// - Firebase, API giá vàng / cổ phiếu / quỹ / crypto: KHÔNG cache, luôn đi thẳng ra mạng để dữ liệu luôn mới.
const CACHE_NAME = 'myfin-shell-v39';
const SHELL_FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './huong-dan.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_FILES))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!isSameOrigin && !isFont) return; // Firebase & API giá: để trình duyệt xử lý trực tiếp

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' && req.destination !== 'iframe' ? caches.match('./index.html') : undefined)))
  );
});

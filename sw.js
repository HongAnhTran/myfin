// Service Worker cho MyFin (PWA)
// - File của app (index.html, icon, manifest, font): "network-first" -> lấy bản mới nhất khi có mạng;
//   mất mạng, hoặc mạng yếu quá 3 giây, thì mở bằng bản đã lưu => app mở nhanh & vẫn chạy offline.
// - Firebase, API giá vàng / cổ phiếu / quỹ / crypto: KHÔNG cache, luôn đi thẳng ra mạng để dữ liệu luôn mới.
const CACHE_NAME = 'myfin-shell-v47';
const NET_WAIT_MS = 3000;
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

  // Mạng yếu: chờ tối đa NET_WAIT_MS rồi mở bằng bản đã lưu; bản mới vẫn tải tiếp ở phía sau để dùng cho lần mở sau.
  let saved = null;
  const fromNet = fetch(req, { cache: 'no-cache' }).then(async (res) => {
    if (res && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      saved = caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
    }
    return res;
  });
  event.waitUntil(fromNet.then(() => saved).catch(() => {}));

  const fromCache = () => caches.match(req).then((hit) => hit || (req.mode === 'navigate' && req.destination !== 'iframe' ? caches.match('./index.html') : undefined));
  const slow = new Promise((resolve) => setTimeout(resolve, NET_WAIT_MS, 'slow'));
  event.respondWith(
    Promise.race([fromNet, slow])
      .then((first) => (first === 'slow' ? caches.match(req).then((hit) => hit || fromNet) : first))
      .catch(() => fromCache().then((hit) => hit || Response.error()))
  );
});

// Service Worker tối giản giúp Chrome/Android nhận diện và cho phép cài đặt MyFin thành ứng dụng (PWA)
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Để trình duyệt xử lý mạng trực tiếp nhằm đảm bảo dữ liệu Firebase và giá thị trường luôn mới nhất
});
/*
 * Service worker – chạy ngầm trong trình duyệt để ứng dụng cài được lên màn hình chính.
 * Nguyên tắc an toàn: KHÔNG lưu trang có dữ liệu nhân viên hay ảnh lịch vào bộ nhớ đệm.
 *  - Trang (HTML) và /api: luôn lấy mới từ máy chủ; mất mạng thì hiện trang “Đang ngoại tuyến”.
 *  - Chỉ lưu tệp tĩnh không chứa dữ liệu: /_next/static (JS/CSS có mã phiên bản), biểu tượng, phông chữ.
 * Đổi VERSION khi sửa tệp này để điện thoại cập nhật.
 */
const VERSION = "v1";
const STATIC = `talk-static-${VERSION}`;
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll([OFFLINE, "/icons/icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("talk-") && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /\.(woff2?|ttf)$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // dữ liệu và ảnh riêng tư: không can thiệp

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE)));
    return;
  }
  if (isStatic(url)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(STATIC).then((c) => c.put(req, copy));
        }
        return res;
      })),
    );
  }
});

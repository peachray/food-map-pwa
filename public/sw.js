// Service Worker v17：離線快取 App Shell 與 213 間餐廳資料庫，略過即時路網路由 API
const CACHE_NAME = "food-map-v18-shell-v1";
const DATA_CACHE = "food-map-v18-data-v1";

const PRECACHE_URLS = [
  "./",
  "manifest.json",
  "data/restaurants.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== DATA_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // 即時路網路由與地址查詢不快取，避免導航狀態過期
  if (
    url.hostname.includes("openstreetmap.de") ||
    url.hostname.includes("project-osrm.org") ||
    url.hostname.includes("nominatim.openstreetmap.org")
  ) {
    return;
  }

  // 餐廳資料庫採 Stale-While-Revalidate，支援離線與快速讀取
  if (url.pathname.endsWith("/data/restaurants.json")) {
    event.respondWith(
      caches.open(DATA_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response("{}", { status: 503 });
      })
    );
    return;
  }

  // 同源資源：網路優先失敗時降級離線快取
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || caches.match("./");
        })
    );
  }
});


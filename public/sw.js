// Kyra service worker — only used by Field mode. Keeps the field page and its scripts
// available offline. Farm data itself is cached by the page (per user), not here.
const CACHE = "kyra-field-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

const isFieldPage = (url) => /^\/farms\/[0-9a-f-]{36}\/field\/?$/.test(url.pathname);
const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg" || url.pathname === "/manifest.webmanifest";

// The page tells us which files it loaded, so they can be cached even on the first visit.
self.addEventListener("message", (e) => {
  if (e.data?.type !== "cache-urls" || !Array.isArray(e.data.urls)) return;
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const u of e.data.urls.slice(0, 300)) {
        try {
          const url = new URL(u, self.location.origin);
          if (url.origin !== self.location.origin || !(isStatic(url) || isFieldPage(url))) continue;
          const res = await fetch(url, { credentials: "same-origin" });
          if (res.ok && !res.redirected) await cache.put(url.pathname, res);
        } catch {}
      }
    })(),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isStatic(url)) {
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(url.pathname);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(url.pathname, res.clone());
        return res;
      })(),
    );
  } else if (req.mode === "navigate" && isFieldPage(url)) {
    // Network first (fresh page when online), cached copy when offline.
    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(req);
          if (res.ok && !res.redirected) cache.put(url.pathname, res.clone());
          return res;
        } catch {
          return (await cache.match(url.pathname)) || new Response("<h1>Offline</h1><p>Open Field mode once while online first.</p>", { headers: { "Content-Type": "text/html" } });
        }
      })(),
    );
  }
});

// ZOOMIDI offline cache. The app talks to the pedal over USB MIDI only, so once it has loaded it can work with
// no network at all (on stage). Pages: network first, cached copy when offline. Built files (hashed names):
// cache first. Google Fonts: cached copy, refreshed in the background.
const CACHE = "zoomidi-v4";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];

// The first visit loads the built files before this worker is in charge, so they never pass through "fetch" below.
// Read their hashed names from the page and store them too; otherwise a first visit can't be reopened offline.
async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })));
  const html = await (await cache.match("./index.html")).text();
  const built = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.addAll(built);
}

self.addEventListener("install", (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    // GitHub Pages lets browsers reuse a page for 10 minutes (Cache-Control: max-age=600); always check for a
    // newer one when online, so an update shows on the next open instead of up to 10 minutes later.
    const res = await fetch(req.url, { cache: "no-cache", credentials: "same-origin" });
    if (res.ok) cache.put("./index.html", res.clone());
    return res;
  } catch {
    return (await cache.match("./index.html")) || (await cache.match("./")) || Response.error();
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const fresh = fetch(req)
    .then((res) => {
      if (res.ok || res.type === "opaque") cache.put(req, res.clone());
      return res;
    })
    .catch(() => hit);
  return hit || fresh;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (req.mode === "navigate") return e.respondWith(networkFirst(req));
  // Built files (assets/, names change with every build): cache first. Manifest and icons: cached copy,
  // refreshed in the background so a new icon or name reaches installed apps.
  if (url.origin === location.origin) return e.respondWith(url.pathname.includes("/assets/") ? cacheFirst(req) : staleWhileRevalidate(req));
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") return e.respondWith(staleWhileRevalidate(req));
});

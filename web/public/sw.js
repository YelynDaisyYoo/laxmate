// LaxMate offline support. Plain file (no build step) so it is easy to read.
// - App files (/_next/static/…) never change once built: cache first.
// - Pages: network first, falling back to the copy kept from the last visit, so a page that was
//   opened once (run mode is opened before training starts) still opens with no signal.
// - Anything else, including every API call (another origin), is left alone: data is never cached here.
const VERSION = "laxmate-v1";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const WARM = ["/", "/training/", "/training/run/", "/records/", "/records/log/", "/manifest.webmanifest", "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.addAll(WARM))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || /\.(png|svg|woff2?|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) await c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate" || url.pathname.endsWith(".txt")) {
    // Pages are cached by path only: ?id=… is read by the page itself.
    const key = url.origin + url.pathname;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone(); // clone now: the page will read the body
            event.waitUntil(caches.open(PAGES).then((c) => c.put(key, copy)));
          }
          return res;
        })
        .catch(async () => (await caches.match(key)) || (await caches.match(url.origin + "/")) || Response.error()),
    );
  }
});

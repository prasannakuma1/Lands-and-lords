/* Lands n Lords service worker: lets phones install the app and open it quickly.
   - App pages and code: network first, so people always get the latest version;
     the saved copy is used only when there is no internet.
   - Map and library files from CDNs (fixed versions): saved copy first.
   - Listings, sign-in, photos and other live data: never saved here. */
const CACHE = "landsnlords-v1";
const SHELL = [
  "./", "index.html", "manifest.webmanifest",
  "js/i18n.js", "js/i18n-te.js", "js/i18n-hi.js", "js/core.js", "js/chat.js", "js/account.js", "js/admin.js", "js/start.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"
];
const CDN = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error()))));
    return;
  }
  if (CDN.test(req.url)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});

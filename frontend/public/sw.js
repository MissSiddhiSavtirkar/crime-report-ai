/* CrimeReport-AI service worker. Caches only the public app shell and static assets.
   Never caches /api/ responses, auth tokens, evidence or any cross-origin request. */
const SHELL = "cr-shell-v1.1";
const ASSETS = ["/offline.html", "/manifest.json", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== "share-target").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function handleShare(request) {
  const form = await request.formData();
  const q = new URLSearchParams();
  ["title", "text", "url"].forEach((k) => { const v = form.get(k); if (v) q.set(k, String(v).slice(0, 4000)); });
  const file = form.get("screenshot");
  if (file && file.size) {
    const c = await caches.open("share-target");
    await c.put("/shared-file", new Response(file, { headers: { "content-type": file.type, "x-name": file.name || "shared.png" } }));
    q.set("shared", "file");
  }
  return Response.redirect(`/citizen/cyber-shield?${q.toString()}`, 303);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.method === "POST" && url.pathname === "/share-target") { e.respondWith(handleShare(req)); return; }
  if (req.method !== "GET" || url.pathname.startsWith("/api/")) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
    return;
  }
  if (url.pathname.startsWith("/static/") || ASSETS.includes(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && url.pathname.startsWith("/static/")) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});

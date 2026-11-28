const cacheName = "maydan-public-shell-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then(async (cache) => {
    await cache.add("/offline.html");
    const page = await fetch("/");
    if (!page.ok) throw new Error("Unavailable application shell");
    const html = await page.clone().text();
    const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s<>]+\.(?:js|css)(?=["'\s<>])/g) ?? [])];
    await cache.addAll(assets);
    await cache.put("/", page);
  }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith("maydan-public-shell-") && key !== cacheName)
      .map((key) => caches.delete(key))
  )));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return await cache.match("/") ?? await cache.match("/offline.html") ?? Response.error();
    }));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request)));
  }
});

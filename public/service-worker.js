/*
 * Time to Leave – service worker.
 * - Notifications (push from the server, local alerts from the open app).
 * - Keeps the app itself on the phone so it opens instantly and without signal.
 *   Live departure data is never cached here (the app keeps its last snapshot itself).
 */

const SHELL = "ttl-shell-v1";
const PAGES = ["/", "/hilfe", "/settings", "/trip"];
const ASSETS = ["/manifest.json", "/icon.svg", "/apple-touch-icon.png", "/icon-192.png"];
/** Wait this long for the network before opening the stored page instead. */
const NETWORK_TIMEOUT_MS = 2500;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => Promise.all([...PAGES, ...ASSETS].map((url) => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("ttl-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function pageKey(url) {
  const path = new URL(url).pathname.replace(/\/$/, "") || "/";
  return PAGES.includes(path) ? path : "/";
}

/** Pages: newest from the network, stored copy if offline or the network is slow. */
async function page(request) {
  const cache = await caches.open(SHELL);
  const key = pageKey(request.url);
  const network = fetch(request).then((res) => {
    if (res.ok && res.type === "basic") cache.put(key, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch {
    /* offline – fall through to the stored page */
  }
  const cached = await cache.match(key);
  if (cached) {
    network.catch(() => {}); // keep updating in the background
    return cached;
  }
  return network;
}

/** Build files never change under the same name: serve from the phone, fetch once. */
async function asset(request) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(page(request));
  } else if (url.pathname.startsWith("/_next/static/") || ASSETS.includes(url.pathname)) {
    event.respondWith(asset(request));
  }
});

// ---------- Notifications ----------
// iOS ignores vibration patterns, custom badges and "keep on screen", so they are not set.

function show(data) {
  const title = data.title || "Time to Leave";
  return self.registration.showNotification(title, {
    body: data.body || "",
    tag: data.tag || "ttl",
    renotify: true,
    icon: "/icon-192.png",
    data: { url: data.url || "/" },
  });
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(show(data));
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "notify") event.waitUntil(show(event.data));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

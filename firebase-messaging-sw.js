const CACHE_NAME = "streamcontrol-v2";
const APP_URL = "https://jona593ec.github.io/streamcontrol/";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(["./", "./manifest.json", "./icon-192.png", "./icon-512.png"]).catch(() => {})
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { notification: { body: event.data ? event.data.text() : "" } };
  }

  const notif = payload.notification || payload.data || {};
  const title = notif.title || "StreamControl";
  const body = notif.body || "Tienes vencimientos por revisar hoy.";
  const icon = notif.icon || "./icon-192.png";
  const url = payload.fcmOptions?.link || payload.data?.url || APP_URL;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge: "./icon-192.png",
      data: { url }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || APP_URL;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(APP_URL) && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});

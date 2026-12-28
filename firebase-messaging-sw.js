importScripts("https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js");

const CACHE_NAME = "streamcontrol-v1";
const APP_URL = "https://jona593ec.github.io/streamcontrol/";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(["./", "./manifest.json", "./icon-192.png", "./icon-512.png"]).catch(() => {}))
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

firebase.initializeApp({
  apiKey: "AIzaSyAMe-EXzUGoFlinqgVIvdtGHtFmf4bekV0",
  authDomain: "streamcontrol-app-f2421.firebaseapp.com",
  projectId: "streamcontrol-app-f2421",
  storageBucket: "streamcontrol-app-f2421.firebasestorage.app",
  messagingSenderId: "723334550009",
  appId: "1:723334550009:web:33fd4d31f25b9ecc446d28"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  if (payload.notification) return;
  const title = payload.data?.title || "StreamControl";
  const body = payload.data?.body || "Tienes vencimientos por revisar hoy.";
  self.registration.showNotification(title, {
    body,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    data: { url: APP_URL }
  });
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

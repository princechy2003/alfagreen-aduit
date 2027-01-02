// Online-only ERP: no customer, staff, salary, or authenticated response cache.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("ag-showroom-")).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: "Alfa Green", body: event.data ? event.data.text() : "" }; }
  const title = data.title || "Alfa Green";
  const options = {
    body: data.body || "",
    icon: data.icon || "/app-icon-192.png?v=2",
    badge: data.badge || "/app-icon-192.png?v=2",
    tag: data.tag || data.type || "ag-notification",
    data: { url: data.url || "/" },
    requireInteraction: false,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === url && "focus" in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});

self.addEventListener("fetch",event=>{
 if(event.request.mode!=="navigate")return;
 event.respondWith(fetch(event.request).catch(()=>new Response("<!doctype html><html><meta name=viewport content='width=device-width,initial-scale=1'><title>Alfa Green offline</title><body style='font:18px system-ui;padding:2rem'><h1>Alfa Green ERP is offline</h1><p>Connect to the internet, then reload. Records have not been saved offline.</p><a href='/'>Try again</a></body></html>",{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})));
});

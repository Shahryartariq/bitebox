// Bitebox's service worker has one job: phones only show a notification through one, so this is
// what lets a cooking timer say "Time's up" when Bitebox isn't the app in front. It keeps no copies
// of pages and doesn't touch network requests.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.path) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => "focus" in w);
      return open ? open.focus() : self.clients.openWindow(path);
    }),
  );
});

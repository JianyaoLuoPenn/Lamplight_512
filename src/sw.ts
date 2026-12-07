// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
/// <reference lib="webworker" />
// One service worker for both offline caching and Web Push, so neither overwrites the other.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | { url: string; revision: string | null })[] };

// App shell (JS/CSS/HTML/fonts/icons) is precached with revisioned URLs.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA navigations fall back to the cached shell. Supabase API/Auth requests are
// cross-origin and never routed here, so private responses are never cached.
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html"), { denylist: [/^\/api\//, /^\/hello_styles(\/|$)/, /\/[^/?]+\.[^/]+$/] }));

// Large floor artwork: cache on first view, same-origin only.
registerRoute(
  ({ url, request }) => url.origin === self.location.origin && request.destination === "image" && url.pathname.startsWith("/fisher/"),
  new CacheFirst({ cacheName: "lamplight-floor-art-v1", plugins: [new ExpirationPlugin({ maxEntries: 12 })] }),
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

// After an approved update activates, take control of open pages right away so they can reload into it.
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

type PushPayload = { title?: string; body?: string; tag?: string; url?: string };

self.addEventListener("push", (event) => {
  let data: PushPayload = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Lamplight", {
      body: data.body ?? "Your study session is still going.",
      tag: data.tag ?? "lamplight-study", // same tag = replaces, never stacks duplicates
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: data.url ?? "/?resume=study" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data?.url as string) ?? "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.focus();
          client.postMessage({ type: "lamplight-resume" });
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});

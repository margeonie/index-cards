/// <reference lib="webworker" />
/**
 * Service Worker: offline aus dem Precache, dazu Empfang von Dateien über das Teilen-Menü
 * (Web Share Target). Geteilte Dateien landen nur im lokalen Cache Storage des Geräts.
 */
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { SHARE_CACHE, SHARE_KEY } from './shareTarget';

declare let self: ServiceWorkerGlobalScope;

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

async function receiveShare(request: Request): Promise<Response> {
  const form = await request.formData();
  const file = form.get('file');
  const cache = await caches.open(SHARE_CACHE);
  if (file instanceof File) {
    await cache.put(
      SHARE_KEY,
      new Response(file, {
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
        },
      }),
    );
  }
  return Response.redirect(new URL('./#/teilen', self.registration.scope).href, 303);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(receiveShare(event.request));
  }
});

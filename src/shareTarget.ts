/** Gemeinsame Konstanten und Abholen geteilter Dateien (App-Seite des Web Share Target). */

export const SHARE_CACHE = 'share-target';
export const SHARE_KEY = 'shared-file';

/** Holt die per Teilen-Menü empfangene Datei ab und löscht sie aus dem Cache. */
export async function takeSharedFile(): Promise<{ name: string; text: string } | null> {
  if (!('caches' in self)) return null;
  const cache = await caches.open(SHARE_CACHE);
  const response = await cache.match(SHARE_KEY);
  if (!response) return null;
  await cache.delete(SHARE_KEY);
  const name = decodeURIComponent(response.headers.get('X-File-Name') ?? 'geteilte-datei');
  return { name, text: await response.text() };
}

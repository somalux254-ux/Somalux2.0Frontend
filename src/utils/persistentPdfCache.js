const CACHE_NAME = 'somalux-pdf-files-v1';
const inFlightCaches = new Map();
const objectUrls = new Map();

const cacheRequestFor = (cacheKey) => new Request(
  `https://somalux.local/pdf-cache/${encodeURIComponent(cacheKey)}`
);

export async function getCachedPersistentPdfSource(cacheKey) {
  if (!cacheKey || typeof window === 'undefined' || !('caches' in window)) return null;
  if (objectUrls.has(cacheKey)) return objectUrls.get(cacheKey);

  try {
    const cache = await caches.open(CACHE_NAME);
    const cachedResponse = await cache.match(cacheRequestFor(cacheKey));
    if (!cachedResponse) return null;

    const blobUrl = URL.createObjectURL(await cachedResponse.blob());
    objectUrls.set(cacheKey, blobUrl);
    return blobUrl;
  } catch {
    return null;
  }
}

export async function getPersistentPdfSource(cacheKey, networkSource) {
  if (!networkSource) return null;
  if (typeof networkSource === 'string' && networkSource.startsWith('blob:')) return networkSource;
  return (await getCachedPersistentPdfSource(cacheKey)) || networkSource;
}

export async function savePersistentPdf(cacheKey, networkSource) {
  if (!cacheKey || !networkSource || typeof window === 'undefined' || !('caches' in window)) return false;
  const existing = inFlightCaches.get(cacheKey);
  if (existing) return existing;

  const request = (async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      const cacheRequest = cacheRequestFor(cacheKey);
      if (await cache.match(cacheRequest)) return true;

      const response = await fetch(networkSource, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Could not save PDF offline (${response.status})`);

      await cache.put(cacheRequest, response);
      return true;
    } catch  {
      throw new Error('Could not save this book for offline reading');
    } finally {
      inFlightCaches.delete(cacheKey);
    }
  })();

  inFlightCaches.set(cacheKey, request);
  return request;
}

export function cachePdfAfterFirstPage(cacheKey, networkSource) {
  savePersistentPdf(cacheKey, networkSource).catch(() => {});
}

export async function clearPersistentPdfCache() {
  objectUrls.forEach(url => URL.revokeObjectURL(url));
  objectUrls.clear();
  return 'caches' in window ? caches.delete(CACHE_NAME) : false;
}

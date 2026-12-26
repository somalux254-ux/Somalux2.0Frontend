import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { cacheDirectBookCoverUrl, evictBookCoverCache, getBookCoverUrl, getBookThumbnailUrl, getCachedBookCoverUrl, getCachedDirectBookCoverUrl } from '../Admin/api';
import { makeTitledCoverFallback, makeBookCoverLoadingFallback } from './bookPanelUtils';

const queuedCoverRequests = [];
const MAX_ACTIVE_COVER_REQUESTS = 6;
let activeCoverRequestCount = 0;
let coverRequestSequence = 0;
let coverQueueScheduled = false;
const coverQueueCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const runCoverRequest = async (request) => {
  try {
    const url = await getBookCoverUrl(request.bookId);
    if (request.active) request.onComplete(url);
  } catch {
    if (request.active) request.onComplete(null);
  } finally {
    activeCoverRequestCount -= 1;
    processCoverQueue();
  }
};

const processCoverQueue = () => {
  coverQueueScheduled = false;
  queuedCoverRequests.sort((first, second) => (
    second.requestPriority - first.requestPriority
    || coverQueueCollator.compare(first.sectorName, second.sectorName)
    || coverQueueCollator.compare(first.title, second.title)
    || first.sequence - second.sequence
  ));

  while (activeCoverRequestCount < MAX_ACTIVE_COVER_REQUESTS && queuedCoverRequests.length > 0) {
    const request = queuedCoverRequests.shift();
    if (!request.active) continue;

    activeCoverRequestCount += 1;
    runCoverRequest(request);
  }
};

const enqueueCoverRequest = (bookId, sectorName, title, requestPriority, onComplete) => {
  const request = {
    bookId,
    sectorName,
    title: String(title || bookId).trim(),
    requestPriority,
    onComplete,
    sequence: coverRequestSequence++,
    active: true,
  };
  queuedCoverRequests.push(request);

  if (!coverQueueScheduled) {
    coverQueueScheduled = true;
    queueMicrotask(processCoverQueue);
  }
  return () => { request.active = false; };
};

export const BookCoverImage = ({
  book,
  className = 'book-coverBKP',
  loading = 'lazy',
  decoding = 'async',
  fetchPriority = 'auto',
  orderedFetch = false,
  requestPriority = 0,
  style,
  preferThumbnail = true,
}) => {
  const bookId = book?.id;
  const bookTitle = book?.title;
  const bookAuthor = book?.author;
  const sectorName = String(book?.genre || book?.categoryName || book?.categoryId || 'Uncategorized').trim();
  const originalCoverUrl = book?.bookImage || book?.cover_image_url || null;
  const thumbnailCoverUrl = preferThumbnail
    ? getBookThumbnailUrl(originalCoverUrl)
    : originalCoverUrl;
  const rawDirectCoverUrl = thumbnailCoverUrl || originalCoverUrl;
  const isGeneratedPlaceholder = url => (
    typeof url === 'string'
    && url.startsWith('data:image/svg+xml')
    && /SomaLux(?:%20|\s)+(?:Book|Library)/i.test(url)
  );
  const directCoverUrl = (
    rawDirectCoverUrl
    && !isGeneratedPlaceholder(rawDirectCoverUrl)
  ) ? rawDirectCoverUrl : null;
  const isNativePlatform = Capacitor.isNativePlatform();
  const originalDirectCoverUrl = originalCoverUrl && !isGeneratedPlaceholder(originalCoverUrl)
    ? originalCoverUrl
    : null;
  const imageRef = useRef(null);
  const signedFallbackTriedRef = useRef(false);
  const originalCoverTriedRef = useRef(false);
  const [source, setSource] = useState(() => makeBookCoverLoadingFallback());
  const [isLoading, setIsLoading] = useState(true);
  const [hasEnteredPriorityRange, setHasEnteredPriorityRange] = useState(false);

  useEffect(() => {
    let active = true;
    signedFallbackTriedRef.current = false;
    originalCoverTriedRef.current = false;
    setHasEnteredPriorityRange(false);
    const fallback = makeTitledCoverFallback(bookTitle, bookAuthor);

    setIsLoading(true);
    setSource(isNativePlatform && directCoverUrl
      ? makeBookCoverLoadingFallback()
      : directCoverUrl || makeBookCoverLoadingFallback());
    if (!bookId) {
      setSource(directCoverUrl || fallback);
      setIsLoading(false);
      return () => { active = false; };
    }

    if (directCoverUrl) {
      let observer;
      let nativeCachePromise = Promise.resolve(null);
      let nativeFetchPromise = null;
      if (isNativePlatform) {
        nativeCachePromise = (async () => {
          try {
            let cachedUrl = await getCachedDirectBookCoverUrl(bookId, directCoverUrl);
            if (!cachedUrl && originalDirectCoverUrl && originalDirectCoverUrl !== directCoverUrl) {
              cachedUrl = await getCachedDirectBookCoverUrl(bookId, originalDirectCoverUrl);
            }
            if (!cachedUrl) cachedUrl = await getCachedBookCoverUrl(bookId);
            return cachedUrl;
          } catch {
            return null;
          }
        })();
        nativeCachePromise.then(cachedUrl => {
          if (active && cachedUrl) setSource(cachedUrl);
        });
      } else {
        setSource(directCoverUrl);
      }

      const loadNativeCover = () => {
        if (!isNativePlatform || nativeFetchPromise) return nativeFetchPromise;
        nativeFetchPromise = (async () => {
          let url = await nativeCachePromise;
          if (!url) url = await cacheDirectBookCoverUrl(bookId, directCoverUrl);
          if (!url && originalDirectCoverUrl && originalDirectCoverUrl !== directCoverUrl) {
            url = await cacheDirectBookCoverUrl(bookId, originalDirectCoverUrl);
          }
          if (!url) {
            try {
              url = await getBookCoverUrl(bookId);
            } catch {}
          }
          if (active) setSource(url || directCoverUrl);
          return url;
        })();
        return nativeFetchPromise;
      };

      if (orderedFetch && imageRef.current && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting) return;
          setHasEnteredPriorityRange(true);
          if (imageRef.current) {
            imageRef.current.loading = 'eager';
            imageRef.current.fetchPriority = 'high';
          }
          observer.disconnect();
          if (isNativePlatform) loadNativeCover();
        }, { rootMargin: requestPriority > 0 ? '500px 350px' : '80px 250px' });
        observer.observe(imageRef.current);
      } else if (isNativePlatform) {
        loadNativeCover();
      }

      return () => {
        active = false;
        observer?.disconnect();
      };
    }

    setSource(fallback);
    setIsLoading(false);

    let cancelQueuedRequest = () => {};
    if (orderedFetch && imageRef.current && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        setHasEnteredPriorityRange(true);
        if (imageRef.current) {
          imageRef.current.loading = 'eager';
          imageRef.current.fetchPriority = 'high';
        }
        observer.disconnect();
        const visibleRequestPriority = requestPriority > 0 ? 10 + requestPriority : 10;
        cancelQueuedRequest = enqueueCoverRequest(bookId, sectorName, bookTitle, visibleRequestPriority, url => {
          if (active) {
            setSource(url || fallback);
            setIsLoading(false);
          }
        });
      }, { rootMargin: requestPriority > 0 ? '500px 350px' : '80px 250px' });
      observer.observe(imageRef.current);

      return () => {
        active = false;
        observer.disconnect();
        cancelQueuedRequest();
      };
    }

    if (orderedFetch) {
      cancelQueuedRequest = enqueueCoverRequest(bookId, sectorName, bookTitle, requestPriority, url => {
        if (active) {
          setSource(url || fallback);
          setIsLoading(false);
        }
      });
    } else {
      cancelQueuedRequest = enqueueCoverRequest(bookId, sectorName, bookTitle, requestPriority, url => {
          if (active) {
            setSource(url || fallback);
            setIsLoading(false);
          }
        });
    }

    return () => {
      active = false;
      cancelQueuedRequest();
    };
  }, [bookId, bookTitle, bookAuthor, sectorName, directCoverUrl, originalDirectCoverUrl, isNativePlatform, orderedFetch, requestPriority]);

  const handleImageError = () => {
    if (bookId) {
      if (source.startsWith('blob:')) {
        evictBookCoverCache(bookId, [directCoverUrl, originalDirectCoverUrl]).catch(() => {});
      } else if (source.startsWith('http') && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'EVICT_CACHED_IMAGE', url: source });
      }
    }

    if (directCoverUrl && originalDirectCoverUrl !== directCoverUrl
      && !originalCoverTriedRef.current) {
      originalCoverTriedRef.current = true;
      setSource(originalDirectCoverUrl);
      setIsLoading(true);
      return;
    }

    if (directCoverUrl && source !== makeTitledCoverFallback(bookTitle, bookAuthor)
      && bookId && !signedFallbackTriedRef.current) {
      signedFallbackTriedRef.current = true;
      const fallback = makeTitledCoverFallback(bookTitle, bookAuthor);
      setSource(fallback);
      setIsLoading(false);
      enqueueCoverRequest(bookId, sectorName, bookTitle, requestPriority, url => {
        setSource(url || fallback);
        setIsLoading(false);
      });
      return;
    }
    setSource(makeTitledCoverFallback(bookTitle, bookAuthor));
    setIsLoading(false);
  };

  const handleImageLoad = () => {
    setIsLoading(false);
  };

  return (
    <img
      src={source}
      ref={imageRef}
      alt={bookTitle || 'Book cover'}
      className={`${className}${isLoading ? ' is-loading-cover' : ''}`}
      loading={hasEnteredPriorityRange ? 'eager' : loading}
      decoding={decoding}
      fetchPriority={orderedFetch ? (hasEnteredPriorityRange ? 'high' : 'auto') : fetchPriority}
      style={style}
      onLoad={handleImageLoad}
      onError={handleImageError}
    />
  );
};

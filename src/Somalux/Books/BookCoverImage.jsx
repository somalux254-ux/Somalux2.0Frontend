import React, { useEffect, useRef, useState } from 'react';
import { getBookCoverUrl, getCachedDirectBookCoverUrl, getDirectBookCoverUrl, getBookThumbnailUrl } from '../Admin/api';
import { makeTitledCoverFallback, makeBookCoverLoadingFallback } from './bookPanelUtils';

const queuedCoverRequests = [];
const MAX_ACTIVE_COVER_REQUESTS = 6;
let activeCoverRequestCount = 0;
let coverRequestSequence = 0;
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
  queuedCoverRequests.sort((first, second) => (
    coverQueueCollator.compare(first.sectorName, second.sectorName)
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

const enqueueCoverRequest = (book, onComplete) => {
  const request = {
    bookId: book.id,
    sectorName: String(book.genre || book.categoryName || book.categoryId || 'Uncategorized').trim(),
    title: String(book.title || book.id).trim(),
    onComplete,
    sequence: coverRequestSequence++,
    active: true,
  };
  queuedCoverRequests.push(request);

  processCoverQueue();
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
  const originalCoverUrl = book?.bookImage || book?.cover_image_url || null;
  const thumbnailCoverUrl = preferThumbnail
    ? getBookThumbnailUrl(originalCoverUrl)
    : originalCoverUrl;
  const rawDirectCoverUrl = thumbnailCoverUrl || originalCoverUrl;
  const directCoverUrl = (
    rawDirectCoverUrl
    && !(typeof rawDirectCoverUrl === 'string'
      && rawDirectCoverUrl.startsWith('data:image/svg+xml')
      && /SomaLux(?:%20|\s)+(?:Book|Library)/i.test(rawDirectCoverUrl))
  ) ? rawDirectCoverUrl : null;
  const imageRef = useRef(null);
  const signedFallbackTriedRef = useRef(false);
  const directCacheStartedRef = useRef(false);
  const [source, setSource] = useState(() => makeBookCoverLoadingFallback());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    signedFallbackTriedRef.current = false;
    directCacheStartedRef.current = false;
    const fallback = makeTitledCoverFallback(book?.title, book?.author);

    setIsLoading(true);
    setSource(directCoverUrl || makeBookCoverLoadingFallback());
    if (!book?.id) {
      setSource(directCoverUrl || fallback);
      setIsLoading(false);
      return () => { active = false; };
    }

    if (directCoverUrl) {
      let observer;
      if (orderedFetch && imageRef.current && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver(([entry]) => {
          if (!entry.isIntersecting) return;
          if (requestPriority > 0 && imageRef.current) {
            imageRef.current.loading = 'eager';
            imageRef.current.fetchPriority = 'high';
          }
          observer.disconnect();
        }, { rootMargin: '900px 800px' });
        observer.observe(imageRef.current);
      }

      getCachedDirectBookCoverUrl(book.id, directCoverUrl)
        .then(url => {
          if (!active) return;
          if (url) setSource(url);
        })
        .catch(() => {
          if (active) setSource(directCoverUrl);
        });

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
        observer.disconnect();
        cancelQueuedRequest = enqueueCoverRequest(book, url => {
          if (active) {
            setSource(url || fallback);
            setIsLoading(false);
          }
        });
      }, { rootMargin: '900px 800px' });
      observer.observe(imageRef.current);

      return () => {
        active = false;
        observer.disconnect();
        cancelQueuedRequest();
      };
    }

    if (orderedFetch) {
      cancelQueuedRequest = enqueueCoverRequest(book, url => {
        if (active) {
          setSource(url || fallback);
          setIsLoading(false);
        }
      });
    } else {
      cancelQueuedRequest = enqueueCoverRequest(book, url => {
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
  }, [book?.id, directCoverUrl, book?.title, book?.author, orderedFetch, requestPriority]);

  const handleImageError = () => {
    if (directCoverUrl && source !== makeTitledCoverFallback(book?.title, book?.author)
      && book?.id && !signedFallbackTriedRef.current) {
      signedFallbackTriedRef.current = true;
      const fallback = makeTitledCoverFallback(book.title, book.author);
      setSource(fallback);
      setIsLoading(false);
      enqueueCoverRequest(book, url => {
        setSource(url || fallback);
        setIsLoading(false);
      });
      return;
    }
    setSource(makeTitledCoverFallback(book?.title, book?.author));
    setIsLoading(false);
  };

  const handleImageLoad = () => {
    setIsLoading(false);
    if (!directCoverUrl || !book?.id || source !== directCoverUrl || directCacheStartedRef.current) return;
    directCacheStartedRef.current = true;
    getDirectBookCoverUrl(book.id, directCoverUrl)
      .then(url => { if (url && url !== directCoverUrl) setSource(url); })
      .catch(() => {});
  };

  return (
    <img
      src={source}
      ref={imageRef}
      alt={book?.title || 'Book cover'}
      className={`${className}${isLoading ? ' is-loading-cover' : ''}`}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      style={style}
      onLoad={handleImageLoad}
      onError={handleImageError}
    />
  );
};

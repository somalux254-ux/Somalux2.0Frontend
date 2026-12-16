import React, { useEffect, useRef, useState } from 'react';
import { getBookCoverUrl, getCachedDirectBookCoverUrl, getDirectBookCoverUrl } from '../Admin/api';
import { makeTitledCoverFallback } from './bookPanelUtils';

const queuedCoverRequests = [];
const MAX_ACTIVE_COVER_REQUESTS = 6;
let activeCoverRequestCount = 0;
let coverRequestSequence = 0;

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
    second.priority - first.priority || first.sequence - second.sequence
  ));

  while (activeCoverRequestCount < MAX_ACTIVE_COVER_REQUESTS && queuedCoverRequests.length > 0) {
    const request = queuedCoverRequests.shift();
    if (!request.active) continue;

    activeCoverRequestCount += 1;
    runCoverRequest(request);
  }
};

const enqueueCoverRequest = (bookId, onComplete, priority = 0) => {
  const request = { bookId, onComplete, priority, sequence: coverRequestSequence++, active: true };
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
}) => {
  const directCoverUrl = book?.bookImage || book?.cover_image_url || book?.cover_url || null;
  const imageRef = useRef(null);
  const signedFallbackTriedRef = useRef(false);
  const directCacheStartedRef = useRef(false);
  const [source, setSource] = useState(() => directCoverUrl || makeTitledCoverFallback(book?.title, book?.author));

  useEffect(() => {
    let active = true;
    signedFallbackTriedRef.current = false;
    directCacheStartedRef.current = false;
    const fallback = makeTitledCoverFallback(book?.title, book?.author);

    setSource(directCoverUrl || fallback);
    if (!book?.id) return () => { active = false; };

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
        .then(url => { if (active && url) setSource(url); })
        .catch(() => {});
      return () => {
        active = false;
        observer?.disconnect();
      };
    }

    let cancelQueuedRequest = () => {};
    if (orderedFetch && imageRef.current && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const bounds = imageRef.current?.getBoundingClientRect();
        const isVisible = bounds && bounds.top < window.innerHeight && bounds.bottom > 0;
        const distance = bounds
          ? Math.max(0, bounds.top >= window.innerHeight ? bounds.top - window.innerHeight : -bounds.bottom)
          : 1000;
        const viewportPriority = isVisible ? 10000 : Math.max(0, 1000 - distance);
        cancelQueuedRequest = enqueueCoverRequest(book.id, url => {
          if (active) setSource(url || fallback);
        }, viewportPriority + requestPriority);
      }, { rootMargin: '900px 800px' });
      observer.observe(imageRef.current);

      return () => {
        active = false;
        observer.disconnect();
        cancelQueuedRequest();
      };
    }

    if (orderedFetch) {
      cancelQueuedRequest = enqueueCoverRequest(book.id, url => {
        if (active) setSource(url || fallback);
      }, requestPriority);
    } else {
      getBookCoverUrl(book.id)
        .then(url => { if (active) setSource(url); })
        .catch(() => { if (active) setSource(fallback); });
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
      if (orderedFetch) {
        enqueueCoverRequest(book.id, url => setSource(url || fallback));
      } else {
        getBookCoverUrl(book.id)
          .then(setSource)
          .catch(() => setSource(fallback));
      }
      return;
    }
    setSource(makeTitledCoverFallback(book?.title, book?.author));
  };

  const handleImageLoad = () => {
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
      className={className}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      style={style}
      onLoad={handleImageLoad}
      onError={handleImageError}
    />
  );
};

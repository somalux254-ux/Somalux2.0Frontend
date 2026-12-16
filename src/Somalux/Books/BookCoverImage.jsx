import React, { useEffect, useRef, useState } from 'react';
import { getBookCoverUrl, getDirectBookCoverUrl } from '../Admin/api';
import { makeTitledCoverFallback } from './bookPanelUtils';

const queuedCoverRequests = [];
const MAX_ACTIVE_COVER_REQUESTS = 4;
let activeCoverRequestCount = 0;

const runCoverRequest = async (request) => {
  try {
    let url = request.directCoverUrl;
    if (url) url = await getDirectBookCoverUrl(request.bookId, url);
    if (!url) url = await getBookCoverUrl(request.bookId);
    if (request.active) request.onComplete(url);
  } catch {
    if (request.active) request.onComplete(null);
  } finally {
    activeCoverRequestCount -= 1;
    processCoverQueue();
  }
};

const processCoverQueue = () => {
  while (activeCoverRequestCount < MAX_ACTIVE_COVER_REQUESTS && queuedCoverRequests.length > 0) {
    const request = queuedCoverRequests.shift();
    if (!request.active) continue;

    activeCoverRequestCount += 1;
    runCoverRequest(request);
  }
};

const enqueueCoverRequest = (bookId, directCoverUrl, onComplete) => {
  const request = { bookId, directCoverUrl, onComplete, active: true };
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
  style,
}) => {
  const directCoverUrl = book?.bookImage || book?.cover_image_url || book?.cover_url || null;
  const imageRef = useRef(null);
  const signedFallbackTriedRef = useRef(false);
  const [source, setSource] = useState(() => makeTitledCoverFallback(book?.title, book?.author));

  useEffect(() => {
    let active = true;
    signedFallbackTriedRef.current = false;
    const fallback = makeTitledCoverFallback(book?.title, book?.author);

    setSource(fallback);
    if (!book?.id) return () => { active = false; };

    let cancelQueuedRequest = () => {};
    if (orderedFetch && imageRef.current && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        cancelQueuedRequest = enqueueCoverRequest(book.id, directCoverUrl, url => {
          if (active) setSource(url || fallback);
        });
      }, { rootMargin: '180px 0px' });
      observer.observe(imageRef.current);

      return () => {
        active = false;
        observer.disconnect();
        cancelQueuedRequest();
      };
    }

    if (orderedFetch) {
      cancelQueuedRequest = enqueueCoverRequest(book.id, directCoverUrl, url => {
        if (active) setSource(url || fallback);
      });
    } else if (directCoverUrl) {
      getDirectBookCoverUrl(book.id, directCoverUrl)
        .then(url => { if (active) setSource(url || fallback); })
        .catch(() => { if (active) setSource(fallback); });
    } else {
      getBookCoverUrl(book.id)
        .then(url => { if (active) setSource(url); })
        .catch(() => { if (active) setSource(fallback); });
    }

    return () => {
      active = false;
      cancelQueuedRequest();
    };
  }, [book?.id, directCoverUrl, book?.title, book?.author, orderedFetch]);

  const handleImageError = () => {
    if (directCoverUrl && source !== makeTitledCoverFallback(book?.title, book?.author)
      && book?.id && !signedFallbackTriedRef.current) {
      signedFallbackTriedRef.current = true;
      const fallback = makeTitledCoverFallback(book.title, book.author);
      if (orderedFetch) {
        enqueueCoverRequest(book.id, null, url => setSource(url || fallback));
      } else {
        getBookCoverUrl(book.id)
          .then(setSource)
          .catch(() => setSource(fallback));
      }
      return;
    }
    setSource(makeTitledCoverFallback(book?.title, book?.author));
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
      onError={handleImageError}
    />
  );
};

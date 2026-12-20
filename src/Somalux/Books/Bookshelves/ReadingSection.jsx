import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CURRENTLY_READING_EVENT, CURRENTLY_READING_LIMIT, getCurrentlyReadingBooks, getCurrentlyReadingIds } from '../../../utils/currentlyReadingBooks';
import { AnimatedBooksShelf } from './AnimatedBooksShelf';
import './ReadingSection.css';
import { preloadBookCoverUrls } from '../../Admin/api';

export const ReadingSection = ({ books = [], userId, activeSector = 'all', renderBookCard, fetchBooksByIds }) => {
  const [readingIds, setReadingIds] = useState(() => getCurrentlyReadingIds(userId));
  const [storedBooks, setStoredBooks] = useState(() => getCurrentlyReadingBooks(userId));
  const refreshedBookIdsRef = useRef(new Set());

  useEffect(() => {
    if (!userId) {
      setStoredBooks([]);
      setReadingIds([]);
      return undefined;
    }

    setStoredBooks(getCurrentlyReadingBooks(userId));
    const refreshReadingIds = (event) => {
      if (event?.detail?.userId && String(event.detail.userId) !== String(userId)) return;
      setReadingIds(getCurrentlyReadingIds(userId));
      const eventBook = event?.detail?.book;
      if (eventBook?.id != null) {
        setStoredBooks(getCurrentlyReadingBooks(userId));
      }
    };

    refreshReadingIds();
    window.addEventListener(CURRENTLY_READING_EVENT, refreshReadingIds);
    window.addEventListener('storage', refreshReadingIds);
    return () => {
      window.removeEventListener(CURRENTLY_READING_EVENT, refreshReadingIds);
      window.removeEventListener('storage', refreshReadingIds);
    };
  }, [userId]);

  useEffect(() => {
    const knownBooks = new Map([...storedBooks, ...books].map(book => [String(book.id), book]));
    const idsToRefresh = readingIds.filter(id => {
      const requestKey = `${userId}:${id}`;
      const currentBook = knownBooks.get(String(id));
      const hasThumbnail = /\.thumb\.webp(?:[?#]|$)/i.test(currentBook?.cover_url || '');
      return !refreshedBookIdsRef.current.has(requestKey) && (!currentBook || !hasThumbnail);
    });
    if (!userId || !idsToRefresh.length || !fetchBooksByIds) return undefined;

    let active = true;
    idsToRefresh.forEach(id => refreshedBookIdsRef.current.add(`${userId}:${id}`));
    fetchBooksByIds(idsToRefresh)
      .then(fetchedBooks => {
        if (!active || !Array.isArray(fetchedBooks) || fetchedBooks.length === 0) return;
        setStoredBooks(previous => {
          const byId = new Map(previous.map(book => [String(book.id), book]));
          fetchedBooks.forEach(book => byId.set(String(book.id), book));
          return Array.from(byId.values());
        });
      })
      .catch(() => {});

    return () => { active = false; };
  }, [books, fetchBooksByIds, readingIds, storedBooks, userId]);

  const readingBooks = useMemo(() => {
    const booksById = new Map([...storedBooks, ...books].map(book => [String(book.id), book]));
    return readingIds.map(id => booksById.get(String(id))).filter(Boolean).slice(0, CURRENTLY_READING_LIMIT);
  }, [books, readingIds, storedBooks]);

  useEffect(() => {
    if (!userId || !readingIds.length) return undefined;

    const idsToPreload = readingIds.filter(id => !refreshedBookIdsRef.current.has(`${userId}:${id}`));
    if (idsToPreload.length) {
      preloadBookCoverUrls(idsToPreload);
    }
  }, [readingIds, userId]);

  useEffect(() => {
    if (storedBooks.length) void preloadBookCoverUrls(storedBooks);
  }, [storedBooks]);

  if (!readingBooks.length) {
    return null;
  }

  return (
    <AnimatedBooksShelf
      mode="reading"
      title="Reading"
      books={readingBooks}
      activeSector={activeSector}
      renderBookCard={renderBookCard}
      emptyText="No books currently being read."
    />
  );
};

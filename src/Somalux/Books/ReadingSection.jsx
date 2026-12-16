import React, { useEffect, useMemo, useState } from 'react';
import { CURRENTLY_READING_EVENT, CURRENTLY_READING_LIMIT, getCurrentlyReadingIds } from '../../utils/currentlyReadingBooks';
import { AnimatedBooksShelf } from './AnimatedBooksShelf';
import './ReadingSection.css';

export const ReadingSection = ({ books = [], userId, activeSector = 'all', renderBookCard, fetchBooksByIds }) => {
  const [readingIds, setReadingIds] = useState([]);
  const [storedBooks, setStoredBooks] = useState([]);

  useEffect(() => {
    setStoredBooks([]);
    if (!userId) {
      setReadingIds([]);
      return undefined;
    }

    const refreshReadingIds = (event) => {
      if (event?.detail?.userId && String(event.detail.userId) !== String(userId)) return;
      setReadingIds(getCurrentlyReadingIds(userId));
      const eventBook = event?.detail?.book;
      if (eventBook?.id != null) {
        setStoredBooks(previous => [
          eventBook,
          ...previous.filter(book => String(book.id) !== String(eventBook.id)),
        ]);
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
    const knownIds = new Set([...books, ...storedBooks].map(book => String(book.id)));
    const missingIds = readingIds.filter(id => !knownIds.has(String(id)));
    if (!userId || !missingIds.length || !fetchBooksByIds) return undefined;

    let active = true;
    fetchBooksByIds(missingIds)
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
    const booksById = new Map([...books, ...storedBooks].map(book => [String(book.id), book]));
    return readingIds.map(id => booksById.get(String(id))).filter(Boolean).slice(0, CURRENTLY_READING_LIMIT);
  }, [books, readingIds, storedBooks]);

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

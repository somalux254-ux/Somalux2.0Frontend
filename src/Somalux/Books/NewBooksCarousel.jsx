import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookCoverImage } from './BookCoverImage';
import './NewBooksCarousel.css';

export const NewBooksCarousel = ({ books = [] }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const newestBooks = useMemo(() => (
    [...books]
      .filter(book => book.createdAt)
      .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime())
      .slice(0, 8)
  ), [books]);

  const visibleBooks = newestBooks.length > 1
    ? [
        newestBooks[activeIndex % newestBooks.length],
        newestBooks[(activeIndex + 1) % newestBooks.length],
      ]
    : newestBooks;

  useEffect(() => {
    if (paused || newestBooks.length < 2) return undefined;

    const timer = setInterval(() => {
      setActiveIndex(index => (index - 2 + newestBooks.length) % newestBooks.length);
    }, 9000);

    return () => clearInterval(timer);
  }, [newestBooks.length, paused]);

  if (!visibleBooks.length) return null;

  return (
    <section
      className="new-books-carousel"
      aria-label="Newest book covers"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {visibleBooks.map((book, slotIndex) => (
        <div className="new-books-carousel__slot" key={slotIndex}>
          <AnimatePresence initial={false}>
            <motion.div
              className="new-books-carousel__cover"
              key={book.id}
              initial={{ opacity: 0, y: slotIndex === 0 ? '18%' : '-18%' }}
              animate={{ opacity: 1, y: '0%' }}
              exit={{ opacity: 0, y: slotIndex === 0 ? '-18%' : '18%' }}
              transition={{
                opacity: { duration: 1.6, ease: 'easeInOut' },
                y: { duration: 2.2, ease: [0.65, 0, 0.35, 1] },
              }}
            >
              <BookCoverImage book={book} loading="eager" />
            </motion.div>
          </AnimatePresence>
        </div>
      ))}
    </section>
  );
};
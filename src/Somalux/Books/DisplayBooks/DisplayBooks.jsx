import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookCoverImage } from '../BookCoverImage';
import { supabase } from '../supabaseClient';
import './DisplayBooks.css';

const FEATURED_BOOKS_CACHE_KEY = 'book_carousel_featured_v1';
const getCachedFeaturedBooks = () => {
  try {
    const cached = JSON.parse(localStorage.getItem(FEATURED_BOOKS_CACHE_KEY) || 'null');
    if (Array.isArray(cached?.books)) {
      return cached.books;
    }
  } catch {}
  return null;
};

export const DisplayBooks = ({ books = [] }) => {
  const [slotIndexes, setSlotIndexes] = useState([0, 1]);
  const nextSlotRef = useRef(1);
  const [paused, setPaused] = useState(false);
  const [featuredBooks, setFeaturedBooks] = useState(getCachedFeaturedBooks);

  const newestBooks = useMemo(() => (
    [...books]
      .filter(book => book.createdAt)
      .sort((first, second) => new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime())
    .slice(0, 30)
  ), [books]);

  useEffect(() => {
    let active = true;
    supabase
      .from('books')
      .select('id, title, author, cover_image_url, created_at')
      .eq('is_carousel_featured', true)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) return;
        const mappedBooks = (data || []).map(book => ({
          ...book,
          bookImage: /\.thumb\.webp(?:[?#]|$)/i.test(book.cover_image_url || '')
            ? book.cover_image_url
            : book.cover_image_url || null,
          createdAt: book.created_at,
        }));
        setFeaturedBooks(mappedBooks);
        try {
          localStorage.setItem(FEATURED_BOOKS_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), books: mappedBooks }));
        } catch {}
      })
      .catch(() => {
        if (active) setFeaturedBooks(null);
      });

    return () => { active = false; };
  }, []);

  const carouselBooks = featuredBooks?.length ? featuredBooks : newestBooks;
  const visibleBooks = slotIndexes
    .map(index => carouselBooks[index % carouselBooks.length])
    .filter(Boolean);

  useEffect(() => {
    if (paused || carouselBooks.length < 3) return undefined;

    const timer = setInterval(() => {
      setSlotIndexes(indexes => {
        const nextIndexes = [...indexes];
        const firstIndex = indexes[0] % carouselBooks.length;
        const secondIndex = indexes[1] % carouselBooks.length;

        if (nextSlotRef.current === 1) {
          nextIndexes[1] = (firstIndex + 2) % carouselBooks.length;
        } else {
          nextIndexes[0] = (secondIndex - 1 + carouselBooks.length) % carouselBooks.length;
        }

        nextSlotRef.current = 1 - nextSlotRef.current;
        return nextIndexes;
      });
    }, 4500);

    return () => clearInterval(timer);
  }, [carouselBooks.length, paused]);

  if (!visibleBooks.length) return null;

  return (
    <section
      className="display-books"
      aria-label="Newest book covers"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {visibleBooks.map((book, slotIndex) => (
        <div className="display-books__slot" key={slotIndex}>
          <AnimatePresence initial={false}>
            <motion.div
              className="display-books__cover"
              key={book.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ opacity: { duration: 1.6, ease: 'easeInOut' } }}
            >
              <BookCoverImage
                book={book}
                loading="eager"
                decoding="sync"
                fetchPriority="high"
                requestPriority={100 - slotIndex}
                orderedFetch
              />
            </motion.div>
          </AnimatePresence>
        </div>
      ))}
    </section>
  );
};
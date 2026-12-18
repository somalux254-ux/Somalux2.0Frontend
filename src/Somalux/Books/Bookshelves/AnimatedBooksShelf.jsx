import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { FiChevronRight } from 'react-icons/fi';
import { scheduleCarouselAutoAdvance } from '../bookPanelUtils';

export const AnimatedBooksShelf = ({
  mode,
  title,
  books,
  activeSector,
  onOpen,
  showAllSectorPage,
  renderBookCard,
  emptyText,
}) => {
  const [order, setOrder] = useState(books);
  const [swap, setSwap] = useState(null);
  const [paused, setPaused] = useState(false);
  const booksRef = useRef(order);
  const swapRef = useRef(swap);
  const slotCursorRef = useRef(0);
  const donorIndexRef = useRef(-1);

  booksRef.current = order;
  swapRef.current = swap;

  useEffect(() => {
    setOrder(books);
    setSwap(null);
    slotCursorRef.current = 0;
    donorIndexRef.current = -1;
  }, [books]);

  useEffect(() => {
    if (activeSector !== 'all' || paused || order.length < 2) return undefined;

    const advance = () => {
      if (swapRef.current) return;

      const currentBooks = booksRef.current;
      if (currentBooks.length < 2) return;

      const activeSlotCount = Math.min(3, currentBooks.length);
      const slotIndex = slotCursorRef.current % activeSlotCount;
      slotCursorRef.current = (slotIndex + 1) % activeSlotCount;

      let donorIndex = donorIndexRef.current < 0 || donorIndexRef.current >= currentBooks.length
        ? currentBooks.length - 1
        : donorIndexRef.current;
      while (donorIndex === slotIndex) {
        donorIndex = (donorIndex - 1 + currentBooks.length) % currentBooks.length;
      }
      donorIndexRef.current = (donorIndex - 1 + currentBooks.length) % currentBooks.length;

      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        const nextBooks = [...currentBooks];
        [nextBooks[slotIndex], nextBooks[donorIndex]] = [nextBooks[donorIndex], nextBooks[slotIndex]];
        booksRef.current = nextBooks;
        setOrder(nextBooks);
        return;
      }

      setSwap({ slotIndex, donorIndex, phase: 'out' });
    };

    return scheduleCarouselAutoAdvance(advance, mode === 'popular' ? 5000 : mode === 'recent' ? 35000 : 20000);
  }, [activeSector, order.length, paused, mode]);

  const handleAnimationComplete = (book, slotIndex, phase, activeSlotIndex, donorIndex) => {
    if (slotIndex !== activeSlotIndex) return;

    if (phase === 'out') {
      const currentBooks = booksRef.current;
      if (currentBooks[slotIndex]?.id !== book.id || donorIndex < 0 || donorIndex >= currentBooks.length) return;

      const nextBooks = [...currentBooks];
      [nextBooks[slotIndex], nextBooks[donorIndex]] = [nextBooks[donorIndex], nextBooks[slotIndex]];
      booksRef.current = nextBooks;
      setOrder(nextBooks);
      setSwap({ slotIndex, donorIndex, phase: 'in' });
    } else if (phase === 'in') {
      setSwap(null);
    }
  };

  if (activeSector !== 'all') return null;

  const headingId = `book-${mode}-heading`;

  return (
    <section className={`book-shelfBKP book-${mode}-sectionBKP`} aria-labelledby={headingId}>
      <div className="book-shelf-headingBKP">
        <h3 className="book-shelf-titleBKP" id={headingId}>{title}</h3>
        {order.length > 0 && onOpen && (
          <button
            type="button"
            className="book-shelf-openBKP"
            aria-expanded={Boolean(showAllSectorPage)}
            onClick={onOpen}
            aria-label={`Open ${title} books`}
          >
            <FiChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
          </button>
        )}
      </div>
      {order.length > 0 ? (
        <div
          className="book-shelf-rowBKP"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onTouchStart={() => setPaused(true)}
          onTouchEnd={() => setPaused(false)}
          onTouchCancel={() => setPaused(false)}
        >
          <AnimatePresence initial={false}>
            {order.map((book, index) => {
              const options = mode === 'popular'
                ? {
                    popularSlotIndex: index,
                    popularPhase: swap && (swap.slotIndex === index || swap.donorIndex === index) ? swap.phase : null,
                    popularActiveSlotIndex: swap?.slotIndex,
                    popularDonorIndex: swap?.donorIndex,
                  }
                : mode === 'recent'
                  ? {
                      recentSlotIndex: index,
                      recentPhase: swap && (swap.slotIndex === index || swap.donorIndex === index) ? swap.phase : null,
                      recentActiveSlotIndex: swap?.slotIndex,
                      recentDonorIndex: swap?.donorIndex,
                    }
                  : {
                      readingSlotIndex: index,
                      readingPhase: swap && (swap.slotIndex === index || swap.donorIndex === index) ? swap.phase : null,
                      readingActiveSlotIndex: swap?.slotIndex,
                      readingDonorIndex: swap?.donorIndex,
                    };

              return renderBookCard(book, index, {
                ...options,
                onAnimationComplete: () => handleAnimationComplete(
                  book,
                  index,
                  mode === 'popular'
                    ? options.popularPhase
                    : mode === 'recent'
                      ? options.recentPhase
                      : options.readingPhase,
                  swap?.slotIndex,
                  swap?.donorIndex,
                ),
              });
            })}
          </AnimatePresence>
        </div>
      ) : (
        <p className="book-popular-emptyBKP">{emptyText}</p>
      )}
    </section>
  );
};
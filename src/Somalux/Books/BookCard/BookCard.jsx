import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookCoverImage } from '../BookCoverImage';
import { highlightSearchText } from '../bookPanelUtils';
import './BookCard.css';

export const BookPanelBookCard = ({ book, index = 0, options = {}, onOpen, searchTerm }) => {
  const shelfMode = options.popularSlotIndex !== undefined
    ? 'popular'
    : options.recentSlotIndex !== undefined
      ? 'recent'
      : options.readingSlotIndex !== undefined
        ? 'reading'
        : null;
  const hasAnimatedSlot = shelfMode !== null;
  const slotIndex = shelfMode === 'popular'
    ? options.popularSlotIndex
    : shelfMode === 'recent'
      ? options.recentSlotIndex
      : shelfMode === 'reading'
        ? options.readingSlotIndex
        : index;
  const phase = shelfMode === 'popular'
    ? options.popularPhase
    : shelfMode === 'recent'
      ? options.recentPhase
      : options.readingPhase;
  const isLeadShelfCover = shelfMode !== null && slotIndex === 0;
  const isPriorityRowCover = slotIndex < 3;
  const coverPriorityProps = {
    fetchPriority: isPriorityRowCover ? 'high' : 'auto',
    requestPriority: isPriorityRowCover ? 3 - slotIndex : 0,
  };
  const coverImage = hasAnimatedSlot ? (
    <div className="book-popular-cover-stackBKP">
      <AnimatePresence initial={false}>
        <motion.div
          className="book-popular-cover-layerBKP"
          key={book.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ opacity: { duration: 7.2, ease: [0.65, 0, 0.35, 1] } }}
        >
          <BookCoverImage book={book} className="book-coverBKP" loading={isLeadShelfCover ? 'eager' : 'lazy'} decoding="async" orderedFetch {...coverPriorityProps} />
        </motion.div>
      </AnimatePresence>
    </div>
  ) : (
    <BookCoverImage book={book} className="book-coverBKP" loading={isLeadShelfCover ? 'eager' : 'lazy'} decoding="async" orderedFetch {...coverPriorityProps} />
  );
  const cardKey = hasAnimatedSlot
    ? `${shelfMode}-slot-${slotIndex}`
    : book.__isCarouselClone ? `${book.id}-carousel-clone` : book.id;

  return (
    <motion.div
      key={cardKey}
      initial={false}
      animate={{ opacity: phase === 'out' ? [1, 0.35] : phase === 'in' ? [0.35, 1] : 1 }}
      exit={{ opacity: 1 }}
      transition={{
        opacity: { duration: 7.2, ease: [0.65, 0, 0.35, 1] },
        layout: { duration: 0.12, ease: 'linear' },
      }}
      layout={hasAnimatedSlot ? false : 'position'}
      onAnimationComplete={() => options.onAnimationComplete?.()}
    >
      <div className="book-cardBKP" onClick={() => onOpen(book)} tabIndex={0}>
        <div className="badge-containerBKP" />
        {coverImage}
        <div className="card-contentBKP">
          <h3 className="book-titleBKP">{highlightSearchText(book.title, searchTerm)}</h3>
          {typeof book.author === 'string'
            && book.author.trim()
            && !/^(unknown(?: author)?|n\/a|none|null)$/i.test(book.author.trim()) && (
            <p className="book-authorBKP">by {highlightSearchText(book.author, searchTerm)}</p>
          )}
          <div className="book-metaBKP" />
        </div>
      </div>
    </motion.div>
  );
};

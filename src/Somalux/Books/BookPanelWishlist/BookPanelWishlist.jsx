import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiBookmark, FiX } from 'react-icons/fi';
import { BookCoverImage } from '../BookCoverImage';
import { highlightSearchText } from '../bookPanelUtils';
import './BookPanelWishlist.css';

export const BookPanelWishlist = ({
  wishlist,
  showWishlist,
  setShowWishlist,
  wishlistBooks,
  viewBookDetails,
  debouncedSearchTerm,
}) => (
  <>
    {wishlist.length > 0 && (
      <motion.button className="wishlist-toggleBKP" onClick={() => setShowWishlist(!showWishlist)} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} aria-label={`Open wishlist with ${wishlist.length} books`}>
        <FiBookmark size={24} />
        <span className="wishlist-countBKP">{wishlist.length}</span>
      </motion.button>
    )}

    <AnimatePresence initial={false}>
      {showWishlist && (
        <motion.div className="wishlist-panelBKP" initial={{ x: 300 }} animate={{ x: 0 }} exit={{ x: 300 }} transition={{ type: 'spring', damping: 25 }}>
          <div className="wishlist-headerBKP">
            <h3 className="wishlist-titleBKP">Your Wishlist</h3>
            <button className="wishlist-close-buttonBKP" onClick={() => setShowWishlist(false)} aria-label="Close wishlist"><FiX size={20} /></button>
          </div>
          <div className="wishlist-booksBKP">
            {wishlistBooks.length > 0 ? wishlistBooks.map(book => (
              <div key={book.id} className="recommendation-itemBKP" onClick={() => { viewBookDetails(book); setShowWishlist(false); }}>
                <BookCoverImage book={book} className="rec-book-imgBKP" loading="lazy" decoding="async" />
                <div className="rec-book-infoBKP">
                  <h4 className="rec-book-titleBKP">{highlightSearchText(book.title, debouncedSearchTerm)}</h4>
                  {typeof book.author === 'string' && book.author.trim() && !/^(unknown(?: author)?|n\/a|none|null)$/i.test(book.author.trim()) && (
                    <p className="rec-book-authorBKP">by {highlightSearchText(book.author, debouncedSearchTerm)}</p>
                  )}
                </div>
              </div>
            )) : <p className="wishlist-emptyBKP">Your wishlist is empty.</p>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  </>
);

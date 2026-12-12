import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { FiChevronLeft } from 'react-icons/fi';
import { BookCoverImage } from './BookCoverImage';
import './BookSectorPage.css';

export const BookSectorPage = ({
  activeSector,
  categories,
  selectedSectorBooks,
  sectorLoading,
  pageLoading,
  hasMore,
  user,
  onBack,
  onSelectSector,
  onSelectBook,
  onLoadMore,
}) => {
  const [sortBy, setSortBy] = useState('default');
  const [visibleBookCount, setVisibleBookCount] = useState(20);
  const resultsRef = useRef(null);
  const sentinelRef = useRef(null);

  const sortedBooks = useMemo(() => {
    const result = [...selectedSectorBooks];
    if (sortBy === 'title') {
      result.sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
    } else if (sortBy === 'author') {
      result.sort((a, b) => (a.author || '').localeCompare(b.author || '', undefined, { sensitivity: 'base' }));
    } else if (sortBy === 'year') {
      result.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    }
    return result;
  }, [selectedSectorBooks, sortBy]);

  useEffect(() => {
    setVisibleBookCount(20);
  }, [activeSector]);

  useEffect(() => {
    const results = resultsRef.current;
    const sentinel = sentinelRef.current;
    if (!results || !sentinel || !user || sectorLoading || pageLoading) return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      if (visibleBookCount < sortedBooks.length) {
        setVisibleBookCount(count => Math.min(count + 3, sortedBooks.length));
      } else if ((activeSector === 'all' || activeSector === 'popular') && hasMore) {
        onLoadMore();
      }
    }, { root: results, rootMargin: '0px 0px 240px' });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeSector, hasMore, onLoadMore, pageLoading, sectorLoading, sortedBooks.length, user, visibleBookCount]);

  return (
  <div className="book-sector-pageBKP">
    <header className="book-sector-page-headerBKP">
      <button type="button" onClick={onBack} aria-label="Back to book sections">
        <FiChevronLeft size={20} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </header>
    <div className="book-sector-page-layoutBKP">
      <aside className="book-sector-sidebarBKP" aria-label="Book sectors">
        <nav>
          <button type="button" className={activeSector === 'popular' ? 'activeBKP' : ''} onClick={() => onSelectSector('popular')}>Popular</button>
          {categories.map(category => (
            <button
              type="button"
              key={category.id}
              className={String(activeSector) === String(category.id) ? 'activeBKP' : ''}
              onClick={() => onSelectSector(String(category.id))}
            >
              {category.name}
            </button>
          ))}
        </nav>
      </aside>
      <section className="book-sector-resultsBKP" ref={resultsRef}>
      {activeSector === 'all' && (
        <div className="book-sector-page-sortBKP">
          <label htmlFor="sector-grid-sort">Sort</label>
          <select
            id="sector-grid-sort"
            value={sortBy}
            onChange={event => {
              setSortBy(event.target.value);
              setVisibleBookCount(8);
            }}
          >
            <option value="default">Default</option>
            <option value="title">Title (A-Z)</option>
            <option value="author">Author (A-Z)</option>
            <option value="year">Year (Newest)</option>
          </select>
        </div>
      )}
      <div className="book-ranking-listBKP">
        {sortedBooks.slice(0, activeSector === 'all' || activeSector === 'popular' ? visibleBookCount : 20).map((book, index) => (
          <motion.article
            key={book.id}
            className="book-ranking-itemBKP"
            initial={false}
            animate={{ opacity: 1, y: 0 }}
            onClick={() => onSelectBook(book)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onSelectBook(book);
              }
            }}
            tabIndex={0}
          >
            <span className="book-ranking-numberBKP">{index + 1}</span>
            <BookCoverImage book={book} className="book-ranking-coverBKP" />
            <div className="book-ranking-infoBKP">
              <h3>{book.title}</h3>
              <p className="book-ranking-authorBKP">{book.author || 'Unknown author'}</p>
                {book.description && <p className="book-ranking-descriptionBKP">{book.description}</p>}
            </div>
          </motion.article>
        ))}
        {!sectorLoading && selectedSectorBooks.length === 0 && <p>No books in this section.</p>}
        {sectorLoading && <div className="book-sector-page-statusBKP">Loading books...</div>}
        {pageLoading && <div className="book-sector-page-statusBKP">Loading more books...</div>}
        {user && (activeSector === 'all' || activeSector === 'popular') && (hasMore || visibleBookCount < selectedSectorBooks.length) && (
          <div className="book-sector-page-sentinelBKP" ref={sentinelRef} aria-hidden="true" />
        )}
      </div>
      </section>
    </div>
  </div>
  );
};

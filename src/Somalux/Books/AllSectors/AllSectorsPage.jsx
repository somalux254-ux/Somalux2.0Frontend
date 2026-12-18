import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { FiChevronLeft } from 'react-icons/fi';
import { BookCoverImage } from '../BookCoverImage';
import './AllSectorsPage.css';

export const AllSectorsPage = ({
  activeSector,
  categories,
  selectedSectorBooks,
  sectorLoading,
  pageLoading,
  hasMore,
  onBack,
  onSelectSector,
  onSelectBook,
  onLoadMore,
}) => {
  const [visibleBookCount, setVisibleBookCount] = useState(20);
  const [activeLetter, setActiveLetter] = useState('All');
  const resultsRef = useRef(null);
  const sentinelRef = useRef(null);

  const visibleCategories = useMemo(() => [...categories]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base', numeric: true })), [categories]);

  const sortedBooks = useMemo(() => [...selectedSectorBooks], [selectedSectorBooks]);

  const alphabetLetters = ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

  const filteredCategories = useMemo(() => {
    if (activeLetter === 'All') return visibleCategories;
    return visibleCategories.filter(category => {
      const name = String(category.name || '').trim();
      return name && name[0].toUpperCase() === activeLetter;
    });
  }, [visibleCategories, activeLetter]);

  const activeCategory = useMemo(() => {
    if (activeSector === 'all' || activeSector === 'popular') return null;
    return categories.find(category => String(category.id) === String(activeSector));
  }, [activeSector, categories]);

  const pageTitle = activeCategory?.name
    || (activeSector === 'popular' ? 'Popular Books' : 'All Sectors');

  useEffect(() => {
    const results = resultsRef.current;
    const sentinel = sentinelRef.current;
    if (!results || !sentinel || sectorLoading || pageLoading) return undefined;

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
  }, [activeSector, sortedBooks.length, hasMore, onLoadMore, pageLoading, sectorLoading, visibleBookCount]);

  return (
  <div className="book-sector-pageBKP">
    <header className="book-sector-page-headerBKP">
      <button type="button" className="book-sector-page-backBKP" onClick={onBack} aria-label="Back to book sections">
        <FiChevronLeft size={20} strokeWidth={2.5} aria-hidden="true" />
        <span>Back</span>
      </button>
      <div className="book-sector-page-headingBKP">
        <h1>{pageTitle}</h1>
      </div>
    </header>
    <div className="book-sector-alphabetBKP" role="group" aria-label="Filter sectors alphabetically">
      {alphabetLetters.map(letter => (
        <button
          type="button"
          key={letter}
          className={activeLetter === letter ? 'activeBKP' : ''}
          aria-pressed={activeLetter === letter}
          onClick={() => setActiveLetter(letter)}
        >
          {letter}
        </button>
      ))}
    </div>
    <div className="book-sector-page-layoutBKP">
      <aside className="book-sector-sidebarBKP" aria-label="Book sectors">
        <nav>
          <button
            type="button"
            className={activeSector === 'all' ? 'activeBKP' : ''}
            onClick={() => onSelectSector('all')}
          >
            All
          </button>
          <button
            type="button"
            className={`${activeSector === 'popular' ? 'activeBKP' : ''}${sectorLoading && activeSector === 'popular' ? ' book-sector-tab-loadingBKP' : ''}`}
            onClick={() => onSelectSector('popular')}
          >
            Popular
            {sectorLoading && activeSector === 'popular' && (
              <span className="book-loading-spinnerBKP book-loading-spinnerBKP--tab" role="status" aria-label="Loading books" />
            )}
          </button>
          {filteredCategories.map(category => (
            <button
              type="button"
              key={category.id}
              className={`${String(activeSector) === String(category.id) ? 'activeBKP' : ''}${sectorLoading && String(activeSector) === String(category.id) ? ' book-sector-tab-loadingBKP' : ''}`}
              onClick={() => onSelectSector(String(category.id))}
            >
              {category.name}
              {sectorLoading && String(activeSector) === String(category.id) && (
                <span className="book-loading-spinnerBKP book-loading-spinnerBKP--tab" role="status" aria-label="Loading books" />
              )}
            </button>
          ))}
        </nav>
      </aside>
      <section className="book-sector-resultsBKP" ref={resultsRef}>
        <div className="book-ranking-listBKP">
          {sortedBooks.slice(0, activeSector === 'all' || activeSector === 'popular' ? visibleBookCount : 20).map((book, index) => (
            <motion.article
              key={book.id}
              className="book-ranking-itemBKP"
              initial={false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ layout: { duration: 0.12, ease: 'linear' } }}
              layout="position"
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
          {!sectorLoading && sortedBooks.length === 0 && <p>No books in this section.</p>}
          {pageLoading && (
            <div className="book-sector-loadingBKP" role="status" aria-label="Loading more books">
              <span className="book-loading-spinnerBKP" aria-hidden="true" />
            </div>
          )}
          {(activeSector === 'all' || activeSector === 'popular') && (hasMore || visibleBookCount < sortedBooks.length) && (
            <div className="book-sector-page-sentinelBKP" ref={sentinelRef} aria-hidden="true" />
          )}
        </div>
      </section>
    </div>
  </div>
  );
};

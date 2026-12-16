import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import { BookCoverImage } from './BookCoverImage';
import './BookPanelShelf.css';

export const BookPanelShelf = ({
  isMounted,
  shelfView,
  showSectorList,
  activeSector,
  categories,
  sectorGroups,
  popularBooks,
  sectorBooks,
  sectorLoading,
  pageLoading,
  loading,
  displayedBooks,
  selectedSectorBooks,
  visibleSectorBookCount,
  sectorListSentinelRef,
  shelfScrollSentinelRef,
  hasMore,
  user,
  setActiveSector,
  setShowSectorList,
  handleSectorTabClick,
  viewBookDetails,
  renderBookCard,
  currentPage,
  handlePageChange,
  highlightSearchText,
  debouncedSearchTerm,
}) => {
  const empty = (shelfView
    ? (showSectorList
      ? (activeSector === 'popular' ? popularBooks.length === 0 : !sectorLoading && sectorBooks.length === 0)
      : sectorGroups.length === 0)
    : displayedBooks.length === 0) && !loading && !pageLoading;

  if (empty) return <div className="empty-stateBKP"><p>No books available right now.</p></div>;

  if (!shelfView) {
    return (
      <>
        <div className="gridBKP"><AnimatePresence initial={false}>{displayedBooks.map(renderBookCard)}</AnimatePresence></div>
        {!(currentPage === 1 && displayedBooks.length < 20) && (
          <div className="book-pagination-actions" style={{ marginTop: 10 }}>
            <button className="btn book-pagination-button" disabled={currentPage <= 1} onClick={() => handlePageChange(currentPage - 1)}>
              <FiChevronLeft size={16} aria-hidden="true" /> Prev
            </button>
            <button className="btn book-pagination-button" disabled={!hasMore} onClick={() => handlePageChange(currentPage + 1)}>
              Next <FiChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </>
    );
  }

  if (showSectorList) {
    return (
      <div className="book-sector-listBKP">
        <aside className="book-sector-sidebarBKP" aria-label="Book sectors">
          <nav>
            <button type="button" className={activeSector === 'popular' ? 'activeBKP' : ''} onClick={() => setActiveSector('popular')}>Popular</button>
            {categories.map((category) => (
              <button type="button" key={category.id} className={String(activeSector) === String(category.id) ? 'activeBKP' : ''} onClick={() => setActiveSector(String(category.id))}>{category.name}</button>
            ))}
          </nav>
        </aside>
        <section className="book-sector-resultsBKP">
          <header className="book-sector-list-headerBKP">
            <h2>{activeSector === 'popular' ? 'Popular' : categories.find((category) => String(category.id) === String(activeSector))?.name || 'Books'}</h2>
            <button onClick={() => setShowSectorList(false)} aria-label="Back to sector rows"><FiChevronLeft size={16} /> Back</button>
          </header>
          <div className="book-ranking-listBKP">
            {selectedSectorBooks.slice(0, visibleSectorBookCount).map((book, index) => (
              <motion.article
                key={book.id}
                className="book-ranking-itemBKP"
                initial={isMounted ? { opacity: 0.98, y: 1 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ layout: { duration: 0.16, ease: 'easeOut' }, opacity: { duration: 0.16 }, y: { duration: 0.16, ease: 'easeOut' } }}
                layout="position"
                onClick={() => viewBookDetails(book)}
                tabIndex={0}
              >
                <span className="book-ranking-numberBKP">{index + 1}</span>
                <BookCoverImage book={book} className="book-ranking-coverBKP" />
                <div className="book-ranking-infoBKP"><h3>{book.title}</h3><p>{book.author || 'Unknown author'}</p><p>{book.description || book.genre}</p></div>
              </motion.article>
            ))}
            {sectorLoading && <div className="book-sector-loadingBKP">Loading books...</div>}
            {pageLoading && <div className="book-sector-loadingBKP">Loading more books...</div>}
            {user && (hasMore || visibleSectorBookCount < selectedSectorBooks.length) && <div className="book-scroll-sentinelBKP" ref={sectorListSentinelRef} />}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="book-sector-viewBKP">
      <nav className="book-sector-tabsBKP" role="tablist" aria-label="Book sectors">
        <button type="button" role="tab" className={activeSector === 'popular' ? 'activeBKP' : ''} onClick={() => handleSectorTabClick('popular')}>Popular</button>
        {categories.map((category) => (
          <button type="button" role="tab" key={category.id} className={String(activeSector) === String(category.id) ? 'activeBKP' : ''} onClick={() => handleSectorTabClick(String(category.id))}>{category.name}</button>
        ))}
      </nav>
      <div className="book-sector-headerBKP"><div className="book-sector-headingBKP"><h2 className="book-shelf-titleBKP">Book sectors</h2></div><button className="book-sector-allBKP" onClick={() => setShowSectorList(true)}>All <FiChevronRight size={16} /></button></div>
      <div className="book-shelvesBKP">
        <section className="book-shelfBKP" id="book-sector-shelf-popular"><h3 className="book-shelf-titleBKP">Popular</h3><div className="book-shelf-rowBKP"><AnimatePresence initial={false}>{popularBooks.map(renderBookCard)}</AnimatePresence></div></section>
        {sectorGroups.map((group) => (
          <section className="book-shelfBKP" id={`book-sector-shelf-${group.id}`} key={group.id}><h3 className="book-shelf-titleBKP">{group.name}</h3><div className="book-shelf-rowBKP"><AnimatePresence initial={false}>{group.books.map(renderBookCard)}</AnimatePresence></div></section>
        ))}
        {pageLoading && <div className="book-sector-loadingBKP">Loading more books...</div>}
        {user && hasMore && <div className="book-scroll-sentinelBKP" ref={shelfScrollSentinelRef} />}
      </div>
    </div>
  );
};

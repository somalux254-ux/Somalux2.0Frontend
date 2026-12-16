import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { FiChevronRight } from 'react-icons/fi';
import { PopularBooksShelf } from './PopularBooksShelf';
import { RecentBooksShelf } from './RecentBooksShelf';
import './BookPanelShelves.css';

export const BookPanelShelves = ({
  activeSector,
  popularBooks,
  onPopularBooksChange,
  onOpenPopularSectorPage,
  recentBooks,
  orderedSectorGroups,
  onOpenSectorGrid,
  showSectorList,
  showAllSectorPage,
  hasMore,
  hasMoreSectorGroups,
  shelfScrollSentinelRef,
  renderBookCard,
}) => (
  <>
    <PopularBooksShelf
      activeSector={activeSector}
      books={popularBooks}
      onBooksChange={onPopularBooksChange}
      onOpen={onOpenPopularSectorPage}
      showAllSectorPage={showAllSectorPage && activeSector === 'popular'}
      renderBookCard={renderBookCard}
    />
    <RecentBooksShelf books={recentBooks} activeSector={activeSector} renderBookCard={renderBookCard} />
    {!showSectorList && !showAllSectorPage && (
      <div className="book-shelvesBKP">
        {orderedSectorGroups.map(group => (
          <section className={`book-shelfBKP${String(activeSector) === String(group.id) ? ' book-shelfBKP--active' : ''}`} id={`book-sector-shelf-${group.id}`} key={group.id}>
            <div className="book-shelf-headingBKP">
              <h3 className="book-shelf-titleBKP">{group.name}</h3>
              <button type="button" className={`book-shelf-openBKP${String(activeSector) === String(group.id) ? ' activeBKP' : ''}`} aria-expanded={String(activeSector) === String(group.id)} onClick={() => onOpenSectorGrid(group.id)} aria-label={`Open ${group.name} books`}>
                <FiChevronRight size={18} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>
            <div className="book-shelf-rowBKP">
              <AnimatePresence initial={false}>{group.books.map(renderBookCard)}</AnimatePresence>
            </div>
          </section>
        ))}
        {(hasMore || hasMoreSectorGroups) && <div className="book-scroll-sentinelBKP" ref={shelfScrollSentinelRef} aria-hidden="true" />}
      </div>
    )}
  </>
);
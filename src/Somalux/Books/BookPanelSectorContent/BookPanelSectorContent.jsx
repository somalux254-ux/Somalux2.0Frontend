import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { FiChevronRight } from 'react-icons/fi';
import { AllSectorsPage } from '../AllSectors/AllSectorsPage';
import { DisplayBooks } from '../DisplayBooks/DisplayBooks';
import { ReadingSection } from '../Bookshelves/ReadingSection';
import { Bookshelves } from '../Bookshelves/Bookshelves';
import './BookPanelSectorContent.css';

export const BookPanelSectorContent = ({
  shelfView,
  showAllSectorPage,
  activeSector,
  books,
  categories,
  populatedSectorIds,
  handleSectorTabClick,
  handleOpenAllSectorPage,
  sectorLoading,
  user,
  renderBookCard,
  fetchReadingBooksByIds,
  popularBooks,
  setPopularBooks,
  handleOpenPopularSectorPage,
  recentBooks,
  orderedSectorGroups,
  hasMoreSectorGroups,
  handleOpenSectorGrid,
  showSectorList,
  hasMore,
  shelfScrollSentinelRef,
  gridSortBy,
  setGridSortBy,
  setGridVisibleBookCount,
  sortedSelectedSectorBooks,
  gridVisibleBookCount,
  selectedSectorBooks,
  pageLoading,
  gridListSentinelRef,
  selectedSectorCategories,
  handleBackToAllBooks,
  handleAllSectorPageSelect,
  viewBookDetails,
  handleLoadMore,
  displayedBooks,
  searchMatchedSectorIds = [],
  onSearchSectorSelect,
}) => (
  shelfView ? (
    <div className="book-sector-viewBKP">
      {!showAllSectorPage && (
        <>
          {activeSector === 'all' && <DisplayBooks books={books} />}
          <div className="book-sector-tab-rowBKP">
            <nav className="book-sector-tabsBKP" role="tablist" aria-label="Book sectors">
              <button type="button" role="tab" className={activeSector === 'all' ? 'activeBKP' : ''} aria-selected={activeSector === 'all'} onClick={() => handleSectorTabClick('all')}>Books</button>
              {categories
                .filter(category => populatedSectorIds.has(String(category.id)))
                .slice()
                .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }))
                .map(category => (
                  <button type="button" role="tab" key={category.id} data-sector-id={String(category.id)} className={String(activeSector) === String(category.id) ? 'activeBKP' : ''} aria-selected={String(activeSector) === String(category.id)} onClick={() => handleSectorTabClick(String(category.id))}>{category.name}</button>
                ))}
            </nav>
            <button type="button" className="book-sector-moreBKP" aria-label="Open all books" title="More" onClick={handleOpenAllSectorPage}><FiChevronRight size={20} strokeWidth={2.5} aria-hidden="true" /></button>
          </div>

          {sectorLoading && <div className="book-sector-tab-loaderBKP" role="status" aria-label="Loading books"><span className="book-loading-spinnerBKP" aria-hidden="true" /></div>}

          {(activeSector === 'all' || activeSector === 'popular') && (
            <ReadingSection books={books} userId={user?.id} activeSector={activeSector} renderBookCard={renderBookCard} fetchBooksByIds={fetchReadingBooksByIds} />
          )}

          <Bookshelves
            activeSector={activeSector}
            popularBooks={popularBooks}
            onPopularBooksChange={setPopularBooks}
            onOpenPopularSectorPage={handleOpenPopularSectorPage}
            recentBooks={recentBooks}
            orderedSectorGroups={orderedSectorGroups}
            hasMoreSectorGroups={hasMoreSectorGroups}
            onOpenSectorGrid={handleOpenSectorGrid}
            showSectorList={showSectorList}
            showAllSectorPage={showAllSectorPage}
            hasMore={hasMore}
            shelfScrollSentinelRef={shelfScrollSentinelRef}
            renderBookCard={renderBookCard}
          />
        </>
      )}

      {showSectorList && (
        <section className="book-sector-expandedBKP">
          {activeSector === 'all' && (
            <div className="book-sector-sortBKP">
              <label htmlFor="sector-grid-sort">Sort</label>
              <select id="sector-grid-sort" value={gridSortBy} onChange={event => { setGridSortBy(event.target.value); setGridVisibleBookCount(10); }}>
                <option value="default">Default</option>
                <option value="title">Title (A-Z)</option>
                <option value="author">Author (A-Z)</option>
                <option value="year">Year (Newest)</option>
              </select>
            </div>
          )}
          <div className="gridBKP">
            <AnimatePresence initial={false}>{sortedSelectedSectorBooks.slice(0, gridVisibleBookCount).map(renderBookCard)}</AnimatePresence>
            {!sectorLoading && selectedSectorBooks.length === 0 && <p>No books in this sector.</p>}
            {pageLoading && <div className="book-sector-loadingBKP" role="status" aria-label="Loading more books"><span className="book-loading-spinnerBKP" aria-hidden="true" /></div>}
            {(hasMore || gridVisibleBookCount < selectedSectorBooks.length) && <div className="book-scroll-sentinelBKP" ref={gridListSentinelRef} aria-hidden="true" />}
          </div>
        </section>
      )}

      {showAllSectorPage && (
        <AllSectorsPage
          activeSector={activeSector}
          categories={selectedSectorCategories}
          selectedSectorBooks={selectedSectorBooks}
          sectorLoading={sectorLoading}
          pageLoading={pageLoading}
          hasMore={hasMore}
          user={user}
          onBack={handleBackToAllBooks}
          onSelectSector={handleAllSectorPageSelect}
          onSelectBook={viewBookDetails}
          onLoadMore={handleLoadMore}
        />
      )}
    </div>
  ) : (
    <div className="book-sector-viewBKP">
      {searchMatchedSectorIds.length > 0 && (
        <>
          <DisplayBooks books={books} />
          <div className="book-sector-tab-rowBKP">
            <div className="book-sector-tabsBKP" role="group" aria-label="Matching book sectors">
              {categories
                .filter(category => searchMatchedSectorIds.includes(String(category.id)))
                .map(category => (
                  <button
                    key={category.id}
                    type="button"
                    className="activeBKP search-matchBKP"
                    aria-pressed="true"
                    onClick={() => onSearchSectorSelect?.(String(category.id))}
                  >
                    {category.name}
                  </button>
                ))}
            </div>
          </div>
        </>
      )}
      <div className="gridBKP"><AnimatePresence initial={false}>{displayedBooks.map(renderBookCard)}</AnimatePresence></div>
    </div>
  )
);

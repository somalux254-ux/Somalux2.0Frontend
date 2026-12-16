import React from 'react';
import { FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch } from 'react-icons/fi';
import { BookCoverImage } from '../../Books/BookCoverImage';

export default function BookLibrary({
  categories,
  categoryId,
  search,
  setSearch,
  loadError,
  loadingBooks,
  books,
  selectedBooks,
  savingId,
  page,
  totalPages,
  setPage,
  togglePick,
  maxPicks,
}) {
  const selectedIds = new Set(selectedBooks.map(book => String(book.id)));
  const activeCategoryName = categories.find(category => String(category.id) === String(categoryId))?.name || 'sector';

  return (
    <section className="sector-picks__library" aria-labelledby="sector-book-library-heading">
      <div className="sector-picks__library-header">
        <h2 id="sector-book-library-heading">Book Library</h2>
        <label className="sector-picks__library-search">
          <FiSearch aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search titles"
            aria-label="Search books in this sector"
          />
        </label>
      </div>

      {loadError && <p className="sector-picks__error">{loadError}</p>}
      {loadingBooks ? (
        <div className="sector-picks__loading" role="status" aria-label="Loading books">
          <span className="sector-picks__spinner" aria-hidden="true" />
        </div>
      ) : books.length ? (
        <div className="sector-picks__book-list">
          {books.map(book => {
            const isSelected = selectedIds.has(String(book.id));
            const disabled = savingId !== null || (!isSelected && selectedBooks.length >= maxPicks);
            return (
              <div className={`sector-picks__book-row${isSelected ? ' is-selected' : ''}`} key={book.id}>
                <BookCoverImage book={book} className="sector-picks__book-cover" />
                <span className="sector-picks__book-details">
                  <span className="sector-picks__book-title">{book.title}</span>
                  <span className="sector-picks__book-author">{book.author || 'Unknown author'}</span>
                </span>
                <button
                  type="button"
                  className={`sector-picks__book-toggle${isSelected ? ' is-selected' : ''}`}
                  disabled={disabled}
                  onClick={() => togglePick(book)}
                  aria-label={`${isSelected ? 'Remove' : 'Add'} ${book.title} ${isSelected ? 'from' : 'to'} ${activeCategoryName} picks`}
                >
                  {isSelected ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
                  <span>{isSelected ? 'Added' : 'Add'}</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : !loadError ? (
        <p className="sector-picks__empty">No books found in this sector.</p>
      ) : null}

      <nav className="sector-picks__pagination" aria-label="Sector book pages">
        <button type="button" disabled={page <= 1 || loadingBooks} onClick={() => setPage(current => current - 1)} aria-label="Previous page">
          <FiChevronLeft aria-hidden="true" />
        </button>
        <span>Page {page} of {totalPages}</span>
        <button type="button" disabled={page >= totalPages || loadingBooks} onClick={() => setPage(current => current + 1)} aria-label="Next page">
          <FiChevronRight aria-hidden="true" />
        </button>
      </nav>
    </section>
  );
}

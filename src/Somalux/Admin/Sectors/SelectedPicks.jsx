import React from 'react';
import { FiArrowUp, FiArrowDown, FiX } from 'react-icons/fi';
import { BookCoverImage } from '../../Books/BookCoverImage';

export default function SelectedPicks({
  categories,
  categoryId,
  selectedSectors,
  selectedBooks,
  loadingPicks,
  savingId,
  maxSelectedSectors,
  maxPicks,
  reorderSector,
  toggleSector,
  reorderPick,
  togglePick,
}) {
  const activeCategoryName = categories.find(category => String(category.id) === String(categoryId))?.name || 'None';

  return (
    <main className="sector-picks__selection-panel" aria-label="Selected Picks">
      <div className="sector-picks__selection-heading">
        <h2>Selected Picks</h2>
        <div className="sector-picks__heading-details">
          <span className="sector-picks__featured-heading">Featured {selectedSectors.length}/{maxSelectedSectors}</span>
          <div className="sector-picks__active">
            <span>Editing</span>
            <strong>{activeCategoryName}</strong>
          </div>
        </div>
      </div>

      <div className="sector-picks__selected-sectors">
        {selectedSectors.map((sectorId, index) => {
          const sector = categories.find(category => String(category.id) === sectorId);
          if (!sector) return null;
          return (
            <span className="sector-picks__selected-sector" key={sectorId}>
              <span>{index + 1}. {sector.name}</span>
              <button type="button" aria-label={`Move ${sector.name} up`} disabled={index === 0 || savingId !== null} onClick={() => reorderSector(index, index - 1)}>
                <FiArrowUp aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Move ${sector.name} down`} disabled={index === selectedSectors.length - 1 || savingId !== null} onClick={() => reorderSector(index, index + 1)}>
                <FiArrowDown aria-hidden="true" />
              </button>
              <button type="button" className="sector-picks__selected-sector-remove" aria-label={`Remove ${sector.name} from featured sectors`} disabled={savingId !== null} onClick={() => toggleSector(sector)}>
                <FiX aria-hidden="true" />
              </button>
            </span>
          );
        })}
      </div>

      <div className="sector-picks__selection-content">
        {loadingPicks ? (
          <div className="sector-picks__loading" role="status" aria-label="Loading selected books">
            <span className="sector-picks__spinner" aria-hidden="true" />
          </div>
        ) : selectedBooks.length ? (
          <ul className="sector-picks__selected-list">
            {selectedBooks.map((book, index) => (
              <li className="sector-picks__selected-item" key={book.id}>
                <span className="sector-picks__selected-order">{index + 1}</span>
                <BookCoverImage book={book} className="sector-picks__selected-cover" />
                <span className="sector-picks__selected-details">
                  <span className="sector-picks__selected-title">{book.title}</span>
                  <span className="sector-picks__selected-author">{book.author || 'Unknown author'}</span>
                </span>
                <div className="sector-picks__selected-controls">
                  <button type="button" className="sector-picks__selected-move" aria-label={`Move ${book.title} up`} disabled={index === 0 || savingId !== null} onClick={() => reorderPick(index, index - 1)}>
                    <FiArrowUp aria-hidden="true" />
                  </button>
                  <button type="button" className="sector-picks__selected-move" aria-label={`Move ${book.title} down`} disabled={index === selectedBooks.length - 1 || savingId !== null} onClick={() => reorderPick(index, index + 1)}>
                    <FiArrowDown aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  className="sector-picks__selected-remove"
                  aria-label={`Remove ${book.title} from sector picks`}
                  title={`Remove ${book.title}`}
                  disabled={savingId !== null}
                  onClick={() => togglePick(book)}
                >
                  <FiX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sector-picks__empty">No picks for this sector yet.</p>
        )}
      </div>
    </main>
  );
}

import React from 'react';
import { FiCheck, FiPlus, FiSearch } from 'react-icons/fi';

export default function SectorList({
  categories,
  categoryId,
  sectorSearch,
  setSectorSearch,
  sectorLetter,
  setSectorLetter,
  sectorAlphabet,
  filteredCategories,
  selectedSectors,
  loadingCategories,
  savingId,
  setCategoryId,
  setPage,
  setLoadError,
  toggleSector,
  maxSelectedSectors,
}) {
  return (
    <aside className="sector-picks__sector-panel" aria-label="Sector List">
      <div className="sector-picks__panel-header">
        <h2 id="sector-picks-heading">Sector List</h2>
        <label className="sector-picks__search">
          <FiSearch aria-hidden="true" />
          <input
            type="search"
            value={sectorSearch}
            onChange={event => setSectorSearch(event.target.value)}
            placeholder="Find a sector"
            aria-label="Search sectors"
          />
        </label>
      </div>

      <div className="sector-picks__alphabet-filter">
        {sectorAlphabet.map(letter => {
          const isActive = letter === sectorLetter;
          return (
            <button
              key={letter}
              type="button"
              className={`sector-picks__alphabet-button${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => {
                setSectorLetter(letter);
                setPage(1);
              }}
            >
              {letter}
            </button>
          );
        })}
      </div>

      <div className="sector-picks__alphabet" role="group" aria-label="Filter sectors by letter">
        {sectorAlphabet.map(letter => (
          <button
            type="button"
            key={letter}
            className={sectorLetter === letter ? 'is-active' : ''}
            onClick={() => setSectorLetter(letter)}
            aria-pressed={sectorLetter === letter}
          >
            {letter}
          </button>
        ))}
      </div>

      <div className="sector-picks__sectors" role="group" aria-label="Choose a sector">
        {filteredCategories.length ? filteredCategories.map((category, sectorIndex) => {
          const sectorId = String(category.id);
          const isActive = sectorId === String(categoryId);
          const isTopSector = selectedSectors.includes(sectorId);
          const featuredPosition = selectedSectors.indexOf(sectorId) + 1;
          return (
            <div className={`sector-picks__sector-wrap${isActive ? ' is-active' : ''}${isTopSector ? ' is-featured' : ''}`} key={sectorId}>
              <button
                type="button"
                className={`sector-picks__sector${isActive ? ' is-active' : ''}${isTopSector ? ' is-top-sector' : ''}`}
                aria-pressed={isActive}
                disabled={loadingCategories || savingId !== null}
                onClick={() => {
                  setCategoryId(sectorId);
                  setPage(1);
                  setLoadError('');
                }}
              >
                <span className="sector-picks__sector-order">{isTopSector ? featuredPosition : sectorIndex + 1}</span>
                <span className="sector-picks__sector-name">{category.name}</span>
              </button>
              <button
                type="button"
                className={`sector-picks__sector-select${isTopSector ? ' is-selected' : ''}`}
                aria-label={`${isTopSector ? 'Remove' : 'Add'} ${category.name} ${isTopSector ? 'from' : 'to'} Top 10 sectors`}
                disabled={savingId !== null || (!isTopSector && selectedSectors.length >= maxSelectedSectors)}
                onClick={() => toggleSector(category)}
              >
                {isTopSector ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
              </button>
            </div>
          );
        }) : (
          <p className="sector-picks__empty">No sectors match this filter.</p>
        )}
      </div>
    </aside>
  );
}

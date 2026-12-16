import React from 'react';
import { FaSearch } from 'react-icons/fa';
import { FiCheck, FiChevronDown, FiFilter, FiX } from 'react-icons/fi';
import './BookPanelControls.css';

export const BookPanelControls = ({
  searchTerm,
  setSearchTerm,
  loadingUser,
  user,
  requireAuth,
  setWelcomeMessage,
  categoryFilterId,
  selectedCategoryName,
  clearCategoryFilter,
  categoryMenuOpen,
  setCategoryMenuOpen,
  categoryMenuRef,
  categories,
  handleCategoryFilterChange,
  toggleFilters,
  showFilters,
  activeFilter,
  handleFilterChange,
  sortBy,
  handleSortChange,
}) => (
  <div className="controlsBKP">
    <div className="search-containerBKP">
      <span className="search-iconBKP" aria-hidden="true"><FaSearch size={14} /></span>
      {categoryFilterId && <span className="search-filter-chipBKP" title={selectedCategoryName}><span>{selectedCategoryName} </span></span>}
      <input
        type="text"
        placeholder={categoryFilterId ? '' : 'Search books by title or author...'}
        value={searchTerm}
        inputMode="search"
        enterKeyHint="search"
        onFocus={(event) => {
          if (!loadingUser && !user) {
            event.currentTarget.blur();
            requireAuth('search');
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onChange={(event) => {
          if (!user) return;
          setSearchTerm(event.target.value);
          setWelcomeMessage(false);
        }}
        className={`search-inputBKP${categoryFilterId ? ' search-inputBKP--with-filter' : ''}`}
        autoComplete="off"
      />
      {searchTerm && (
        <button type="button" onClick={() => setSearchTerm('')} className="clear-buttonBKP" aria-label="Clear search text">
          <FiX size={16} />
        </button>
      )}
      {categoryFilterId && (
        <button type="button" onClick={clearCategoryFilter} className="clear-buttonBKP" aria-label={`Remove ${selectedCategoryName} filter`} title={`Remove ${selectedCategoryName} filter`}>
          <FiX size={16} />
        </button>
      )}
    </div>

    <div className="filter-wrapperBKP">
      <div className="category-filter-wrapperBKP" ref={categoryMenuRef}>
        <button
          type="button"
          className={`category-filterBKP${categoryMenuOpen ? ' activeBKP' : ''}`}
          onClick={() => setCategoryMenuOpen((open) => !open)}
          aria-expanded={categoryMenuOpen}
          aria-haspopup="menu"
          aria-label="Filter books by category"
        >
          <span>{categoryFilterId ? selectedCategoryName : 'All'}</span>
          <FiChevronDown className="category-filter-chevronBKP" size={17} strokeWidth={3} />
        </button>
        {categoryMenuOpen && (
          <div className="category-filter-menuBKP" role="menu">
            <button type="button" role="menuitem" className={!categoryFilterId ? 'is-selected' : ''} onClick={() => handleCategoryFilterChange({ target: { value: '' } })}>
              <span>All</span>{!categoryFilterId && <FiCheck size={14} />}
            </button>
            {categories.map((category) => (
              <button
                type="button"
                role="menuitem"
                className={String(categoryFilterId) === String(category.id) ? 'is-selected' : ''}
                key={category.id}
                onClick={() => handleCategoryFilterChange({ target: { value: String(category.id) } })}
              >
                <span>{category.name}</span>{String(categoryFilterId) === String(category.id) && <FiCheck size={14} />}
              </button>
            ))}
          </div>
        )}
      </div>

      <button onClick={toggleFilters} className={`filter-buttonBKP ${showFilters ? 'activeBKP' : ''}`} style={{ display: 'none' }}>
        <FiFilter /> {activeFilter !== 'all' && '• '}Filters
      </button>

      {showFilters && (
        <div className="filter-dropdownBKP" style={{ display: 'none' }}>
          <div className="filter-sectionBKP">
            <h4>Filter by:</h4>
            {[['all', 'All Books'], ['new', 'New Releases'], ['wishlist', 'My Wishlist']].map(([value, label]) => (
              <div key={value} className={`filter-optionBKP ${activeFilter === value ? 'activeBKP' : ''}`} onClick={() => handleFilterChange(value)}>{label}</div>
            ))}
          </div>
          <div className="filter-sectionBKP">
            <h4>Sort by:</h4>
            {[['default', 'Default'], ['title', 'Title (A-Z)'], ['author', 'Author (A-Z)'], ['year', 'Year (Newest)']].map(([value, label]) => (
              <div key={value} className={`filter-optionBKP ${sortBy === value ? 'activeBKP' : ''}`} onClick={() => handleSortChange(value)}>{label}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  </div>
);

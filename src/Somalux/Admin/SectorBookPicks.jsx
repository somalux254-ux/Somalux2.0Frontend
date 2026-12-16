import React, { useEffect, useMemo, useState } from 'react';
import { FiArrowDown, FiArrowUp, FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAdminUI } from './AdminUIContext';
import { BookCoverImage } from '../Books/BookCoverImage';
import { supabase } from '../Books/supabaseClient';
import { fetchCategories } from '../Category/categoryApi';
import { isSyntheticCategoryId } from '../Category/defaultBookCategories';

const PAGE_SIZE = 20;
const MAX_PICKS_PER_SECTOR = 20;
const MAX_SELECTED_SECTORS = 10;
const BOOK_FIELDS = 'id, title, author, cover_image_url, created_at';

const SectorBookPicks = () => {
  const { showToast } = useAdminUI();
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState('');
  const [selectedBooks, setSelectedBooks] = useState([]);
  const [books, setBooks] = useState([]);
  const [search, setSearch] = useState('');
  const [sectorSearch, setSectorSearch] = useState('');
  const [sectorLetter, setSectorLetter] = useState('All');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalBooks, setTotalBooks] = useState(0);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [loadingPicks, setLoadingPicks] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedSectors, setSelectedSectors] = useState([]);

  useEffect(() => {
    let active = true;
    fetchCategories()
      .then(rows => {
        if (!active) return;
        const realCategories = rows.filter(category => !isSyntheticCategoryId(category.id));
        setCategories(realCategories);
        setCategoryId(current => current && realCategories.some(category => String(category.id) === String(current))
          ? current
          : String(realCategories[0]?.id || ''));
      })
      .catch(error => {
        if (active) setLoadError(error?.message || 'Could not load sectors.');
      })
      .finally(() => {
        if (active) setLoadingCategories(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    supabase
      .from('category_sector_picks')
      .select('category_id, display_order')
      .order('display_order', { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setLoadError(error.message || 'Could not load selected sectors.');
          return;
        }
        setSelectedSectors((data || []).map(row => String(row.category_id)));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    if (!categoryId) {
      setSelectedBooks([]);
      setBooks([]);
      return () => { active = false; };
    }

    setLoadingPicks(true);
    supabase
      .from('category_book_picks')
      .select('book_id, display_order')
      .eq('category_id', categoryId)
      .order('display_order', { ascending: true })
      .then(async ({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        const pickRows = data || [];
        if (!pickRows.length) {
          setSelectedBooks([]);
          return;
        }
        const { data: bookRows, error: booksError } = await supabase
          .from('books')
          .select(BOOK_FIELDS)
          .in('id', pickRows.map(row => row.book_id));
        if (!active) return;
        if (booksError) throw booksError;
        const booksById = new Map((bookRows || []).map(book => [String(book.id), book]));
        setSelectedBooks(pickRows.map(row => booksById.get(String(row.book_id))).filter(Boolean));
      })
      .catch(error => {
        if (active) {
          setSelectedBooks([]);
          setLoadError(error?.message || 'Could not load sector picks. Confirm the sector-picks migration has been applied.');
        }
      })
      .finally(() => {
        if (active) setLoadingPicks(false);
      });

    return () => { active = false; };
  }, [categoryId]);

  useEffect(() => {
    let active = true;
    if (!categoryId) {
      setBooks([]);
      setTotalBooks(0);
      return () => { active = false; };
    }

    setLoadingBooks(true);
    let query = supabase
      .from('books')
      .select(BOOK_FIELDS, { count: 'exact' })
      .eq('category_id', categoryId)
      .order('title', { ascending: true })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    if (debouncedSearch) query = query.ilike('title', `%${debouncedSearch}%`);

    query.then(({ data, count, error }) => {
      if (!active) return;
      if (error) {
        setLoadError(error.message || 'Could not load sector books.');
        setBooks([]);
        return;
      }
      setBooks(data || []);
      setTotalBooks(count || 0);
    }).finally(() => {
      if (active) setLoadingBooks(false);
    });

    return () => { active = false; };
  }, [categoryId, debouncedSearch, page]);

  const togglePick = async (book) => {
    if (!categoryId || savingId) return;
    const selectedIndex = selectedBooks.findIndex(item => String(item.id) === String(book.id));
    if (selectedIndex < 0 && selectedBooks.length >= MAX_PICKS_PER_SECTOR) {
      showToast({ type: 'error', message: `Choose up to ${MAX_PICKS_PER_SECTOR} books for this sector.` });
      return;
    }

    setSavingId(book.id);
    setLoadError('');
    try {
      if (selectedIndex >= 0) {
        const { error } = await supabase
          .from('category_book_picks')
          .delete()
          .eq('category_id', categoryId)
          .eq('book_id', book.id);
        if (error) throw error;

        const remaining = selectedBooks.filter(item => String(item.id) !== String(book.id));
        for (let index = selectedIndex; index < remaining.length; index += 1) {
          const { error: orderError } = await supabase
            .from('category_book_picks')
            .update({ display_order: index + 1 })
            .eq('category_id', categoryId)
            .eq('book_id', remaining[index].id);
          if (orderError) throw orderError;
        }
        setSelectedBooks(remaining);
      } else {
        const { error } = await supabase
          .from('category_book_picks')
          .insert({ category_id: categoryId, book_id: book.id, display_order: selectedBooks.length + 1 });
        if (error) throw error;
        setSelectedBooks(current => [...current, book]);
      }
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not update sector picks.' });
    } finally {
      setSavingId(null);
    }
  };

  const reorderPick = async (fromIndex, toIndex) => {
    if (!categoryId || fromIndex === toIndex || toIndex < 0 || toIndex >= selectedBooks.length || savingId) return;

    const previous = selectedBooks;
    const reordered = [...selectedBooks];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);

    setSavingId(moved.id);
    setLoadError('');
    setSelectedBooks(reordered);

    try {
      const results = await Promise.all(reordered.map((book, index) =>
        supabase
          .from('category_book_picks')
          .update({ display_order: index + 1 })
          .eq('category_id', categoryId)
          .eq('book_id', book.id)
      ));
      const failed = results.find(result => result.error);
      if (failed) throw failed.error;
    } catch (error) {
      setSelectedBooks(previous);
      showToast({ type: 'error', message: error?.message || 'Could not update sector book order.' });
    } finally {
      setSavingId(null);
    }
  };

  const replaceSectorPicks = async (sectorIds) => {
    if (sectorIds.length) {
      const { error: deleteError } = await supabase
        .from('category_sector_picks')
        .delete()
        .in('category_id', sectorIds);
      if (deleteError) throw deleteError;

      const rows = sectorIds.map((id, index) => ({
        category_id: id,
        display_order: index + 1,
      }));
      const { error: insertError } = await supabase
        .from('category_sector_picks')
        .insert(rows);
      if (insertError) throw insertError;
    }
  };

  const toggleSector = async (category) => {
    if (savingId) return;
    const sectorId = String(category.id);
    const selectedIndex = selectedSectors.findIndex(id => id === sectorId);

    if (selectedIndex < 0 && selectedSectors.length >= MAX_SELECTED_SECTORS) {
      showToast({ type: 'error', message: `Choose up to ${MAX_SELECTED_SECTORS} sectors.` });
      return;
    }

    setSavingId(sectorId);
    setLoadError('');
    try {
      if (selectedIndex >= 0) {
        const remaining = selectedSectors.filter(id => id !== sectorId);
        const { error } = await supabase
          .from('category_sector_picks')
          .delete()
          .eq('category_id', sectorId);
        if (error) throw error;

        await replaceSectorPicks(remaining);
        setSelectedSectors(remaining);
      } else {
        const reordered = [...selectedSectors, sectorId];
        await replaceSectorPicks(reordered);
        setSelectedSectors(reordered);
      }
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not update selected sectors.' });
    } finally {
      setSavingId(null);
    }
  };

  const reorderSector = async (fromIndex, toIndex) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= selectedSectors.length || savingId) return;
    const previous = selectedSectors;
    const reordered = [...selectedSectors];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);

    setSavingId(moved);
    setSelectedSectors(reordered);
    try {
      await replaceSectorPicks(reordered);
    } catch (error) {
      setSelectedSectors(previous);
      showToast({ type: 'error', message: error?.message || 'Could not reorder sectors.' });
    } finally {
      setSavingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalBooks / PAGE_SIZE));
  const selectedIds = new Set(selectedBooks.map(book => String(book.id)));

  const filteredCategories = useMemo(() => {
    const query = sectorSearch.trim().toLowerCase();
    return categories
      .filter(category => {
        const name = String(category.name || '').trim();
        const first = name.charAt(0).toUpperCase();
        const matchesLetter = sectorLetter === 'All'
          || (sectorLetter === '#' ? !/[A-Za-z]/.test(first) : first === sectorLetter);
        const matchesSearch = !query || name.toLowerCase().includes(query);
        return matchesLetter && matchesSearch;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }));
  }, [categories, sectorLetter, sectorSearch]);

  const sectorAlphabet = useMemo(
    () => ['All', '#', ...Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index))],
    []
  );

  return (
    <div className="display-page sector-picks__page">
      <header className="display-page__header sector-picks__page-header">
        <div>
          <h1>Sector book picks</h1>
          <p>Choose sectors, then pick up to 20 books for each.</p>
        </div>
        <span className="display-page__count" aria-live="polite">
          {selectedBooks.length} / {MAX_PICKS_PER_SECTOR} books
        </span>
      </header>

      <div className="sector-picks__workspace">
        <aside className="sector-picks__sector-panel">
          <div className="sector-picks__panel-header">
            <h2 id="sector-picks-heading">Sectors</h2>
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
            {filteredCategories.length ? filteredCategories.map(category => {
              const sectorId = String(category.id);
              const isActive = sectorId === String(categoryId);
              const isTopSector = selectedSectors.includes(sectorId);
              return (
                <div className="sector-picks__sector-wrap" key={sectorId}>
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
                    {category.name}
                  </button>
                  <button
                    type="button"
                    className={`sector-picks__sector-select${isTopSector ? ' is-selected' : ''}`}
                    aria-label={`${isTopSector ? 'Remove' : 'Add'} ${category.name} ${isTopSector ? 'from' : 'to'} Top 10 sectors`}
                    disabled={savingId !== null || (!isTopSector && selectedSectors.length >= MAX_SELECTED_SECTORS)}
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

        <main className="sector-picks__selection-panel">
          <div className="sector-picks__selection-heading">
            <h2>Selected picks</h2>
            <div className="sector-picks__active">
              <span>Editing</span>
              <strong>{categories.find(category => String(category.id) === String(categoryId))?.name || 'None'}</strong>
            </div>
          </div>

          <div className="sector-picks__selected-sectors">
            <span className="sector-picks__selected-sectors-label">
              Featured {selectedSectors.length}/{MAX_SELECTED_SECTORS}
            </span>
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
              <div className="display-page__loading" role="status" aria-label="Loading selected books">
                <span className="display-page__spinner" aria-hidden="true" />
              </div>
            ) : selectedBooks.length ? (
              <ul className="display-selected-list">
                {selectedBooks.map((book, index) => (
                  <li className="display-selected-item" key={book.id}>
                    <span className="display-selected-item__order">{index + 1}</span>
                    <BookCoverImage book={book} className="display-selected-item__cover" />
                    <span className="display-selected-item__details">
                      <span className="display-selected-item__title">{book.title}</span>
                      <span className="display-selected-item__author">{book.author || 'Unknown author'}</span>
                    </span>
                    <button
                      type="button"
                      className="display-selected-item__remove"
                      aria-label={`Remove ${book.title} from sector picks`}
                      title={`Remove ${book.title}`}
                      disabled={savingId !== null}
                      onClick={() => togglePick(book)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                    <div className="display-selected-item__controls">
                      <button type="button" className="display-selected-item__move" aria-label={`Move ${book.title} up`} disabled={index === 0 || savingId !== null} onClick={() => reorderPick(index, index - 1)}>
                        <FiArrowUp aria-hidden="true" />
                      </button>
                      <button type="button" className="display-selected-item__move" aria-label={`Move ${book.title} down`} disabled={index === selectedBooks.length - 1 || savingId !== null} onClick={() => reorderPick(index, index + 1)}>
                        <FiArrowDown aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="display-page__empty">No picks for this sector yet.</p>
            )}
          </div>
        </main>
      </div>

      <section className="display-page__library" aria-labelledby="sector-book-library-heading">
        <div className="display-page__library-header">
          <h2 id="sector-book-library-heading">Books in sector</h2>
          <label className="display-search">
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

        {loadError && <p className="display-page__error">{loadError}</p>}
        {loadingBooks ? (
          <div className="display-page__loading" role="status" aria-label="Loading books">
            <span className="display-page__spinner" aria-hidden="true" />
          </div>
        ) : books.length ? (
          <div className="display-book-list">
            {books.map(book => {
              const isSelected = selectedIds.has(String(book.id));
              const disabled = savingId !== null || (!isSelected && selectedBooks.length >= MAX_PICKS_PER_SECTOR);
              return (
                <div className={`display-book-row${isSelected ? ' is-selected' : ''}`} key={book.id}>
                  <BookCoverImage book={book} className="display-book-row__cover" />
                  <span className="display-book-row__details">
                    <span className="display-book-row__title">{book.title}</span>
                    <span className="display-book-row__author">{book.author || 'Unknown author'}</span>
                  </span>
                  <button
                    type="button"
                    className={`display-book-row__toggle${isSelected ? ' is-selected' : ''}`}
                    disabled={disabled}
                    onClick={() => togglePick(book)}
                    aria-label={`${isSelected ? 'Remove' : 'Add'} ${book.title} ${isSelected ? 'from' : 'to'} ${categories.find(category => String(category.id) === String(categoryId))?.name || 'sector'} picks`}
                  >
                    {isSelected ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
                    <span>{isSelected ? 'Picked' : 'Pick'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : !loadError ? (
          <p className="display-page__empty">No books found in this sector.</p>
        ) : null}

        <nav className="display-pagination" aria-label="Sector book pages">
          <button type="button" disabled={page <= 1 || loadingBooks} onClick={() => setPage(current => current - 1)} aria-label="Previous page">
            <FiChevronLeft aria-hidden="true" />
          </button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages || loadingBooks} onClick={() => setPage(current => current + 1)} aria-label="Next page">
            <FiChevronRight aria-hidden="true" />
          </button>
        </nav>
      </section>
    </div>
  );
};

export default SectorBookPicks;
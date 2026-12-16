import React, { useEffect, useMemo, useState } from 'react';
import { FiArrowDown, FiArrowUp, FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { AdminUIProvider, useAdminUI } from '../AdminUIContext';
import { supabase } from '../../Books/supabaseClient';
import { fetchCategories } from '../../Category/categoryApi';
import { isSyntheticCategoryId } from '../../Category/defaultBookCategories';
import PageHeader from './PageHeader';
import SectorList from './SectorList';
import SelectedPicks from './SelectedPicks';
import BookLibrary from './BookLibrary';
import './Sectors.css';
import './SectorList.css';
import './SelectedPicks.css';
import './BookLibrary.css';

const PAGE_SIZE = 25;
const MAX_PICKS_PER_SECTOR = 20;
const MAX_SELECTED_SECTORS = 10;
const BOOK_FIELDS = 'id, title, author, cover_image_url, created_at';

const Sectors = () => {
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
    <div className="sector-picks__page">
      <PageHeader
        selectedBooksCount={selectedBooks.length}
        maxPicks={MAX_PICKS_PER_SECTOR}
      />

      <div className="sector-picks__workspace">
        <SectorList
          categories={categories}
          categoryId={categoryId}
          sectorSearch={sectorSearch}
          setSectorSearch={setSectorSearch}
          sectorLetter={sectorLetter}
          setSectorLetter={setSectorLetter}
          sectorAlphabet={sectorAlphabet}
          filteredCategories={filteredCategories}
          selectedSectors={selectedSectors}
          loadingCategories={loadingCategories}
          savingId={savingId}
          setCategoryId={setCategoryId}
          setPage={setPage}
          setLoadError={setLoadError}
          toggleSector={toggleSector}
          maxSelectedSectors={MAX_SELECTED_SECTORS}
        />

        <SelectedPicks
          categories={categories}
          categoryId={categoryId}
          selectedSectors={selectedSectors}
          selectedBooks={selectedBooks}
          loadingPicks={loadingPicks}
          savingId={savingId}
          maxSelectedSectors={MAX_SELECTED_SECTORS}
          maxPicks={MAX_PICKS_PER_SECTOR}
          reorderSector={reorderSector}
          toggleSector={toggleSector}
          reorderPick={reorderPick}
          togglePick={togglePick}
        />
      </div>

      <BookLibrary
        categories={categories}
        categoryId={categoryId}
        search={search}
        setSearch={setSearch}
        loadError={loadError}
        loadingBooks={loadingBooks}
        books={books}
        selectedBooks={selectedBooks}
        savingId={savingId}
        page={page}
        totalPages={totalPages}
        setPage={setPage}
        togglePick={togglePick}
        maxPicks={MAX_PICKS_PER_SECTOR}
      />
    </div>
  );
};

const SectorsPage = () => (
  <AdminUIProvider>
    <Sectors />
  </AdminUIProvider>
);

export default SectorsPage;
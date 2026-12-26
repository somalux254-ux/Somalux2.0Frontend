import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

export const useBookPanelFiltering = ({
  books,
  setBooks,
  categories,
  mapRowToUi,
  categoryRefreshVersion,
  debouncedSearchTerm,
  activeFilter,
  setActiveFilter,
  sortBy,
  wishlist,
  currentPage,
  setCurrentPage,
  searchTerm,
  setSearchTerm,
  setWelcomeMessage,
  locationSearch,
  navigate,
}) => {
  const [focusedBookId, setFocusedBookId] = useState(null);
  const [categoryFilterId, setCategoryFilterId] = useState(null);
  const [categoryFilterName, setCategoryFilterName] = useState(null);
  const [filteredByCategory, setFilteredByCategory] = useState(null);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const categoryMenuRef = useRef(null);

  useEffect(() => {
    const closeCategoryMenu = event => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(event.target)) {
        setCategoryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeCategoryMenu);
    return () => document.removeEventListener('mousedown', closeCategoryMenu);
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(locationSearch || '');
      const categoryId = params.get('category');
      const categoryName = params.get('categoryName');
      const bookId = params.get('book');
      if (categoryId) {
        setCategoryFilterId(categoryId);
        setCategoryFilterName(categoryName || null);
        setFilteredByCategory([]);
        setCurrentPage(1);
        setWelcomeMessage(false);
      } else {
        setCategoryFilterId(null);
        setCategoryFilterName(null);
        setFilteredByCategory(null);
      }
      if (bookId) {
        setFocusedBookId(bookId);
        setCategoryFilterId(null);
        setCategoryFilterName(null);
        setFilteredByCategory(null);
        setSearchTerm('');
        setActiveFilter('all');
        setCurrentPage(1);
        setWelcomeMessage(false);
      }
    } catch {}
  }, [locationSearch, setActiveFilter, setCurrentPage, setSearchTerm, setWelcomeMessage]);

  useEffect(() => {
    if (!focusedBookId || books.some(book => String(book.id) === String(focusedBookId))) return undefined;

    let active = true;
    (async () => {
      try {
        const { data: row, error } = await supabase
          .from('books')
          .select('id, title, author, description, year, language, isbn, cover_image_url, file_url, created_at, downloads_count, pages, publisher, rating, rating_count')
          .eq('id', focusedBookId)
          .maybeSingle();
        if (error || !row) return;
        const mapped = mapRowToUi(row, 50);
        if (!active) return;
        setBooks(previous => previous.some(book => String(book.id) === String(mapped.id))
          ? previous
          : [mapped, ...previous]);
      } catch {}
    })();

    return () => { active = false; };
  }, [focusedBookId, books, mapRowToUi, setBooks]);

  useEffect(() => {
    if (!categoryFilterId) return undefined;

    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase
          .from('books')
          .select('id, title, author, description, category_id, cover_image_url, file_url, downloads_count, pages, rating, rating_count, created_at')
          .eq('category_id', categoryFilterId)
          .order('created_at', { ascending: false })
          .limit(1000);
        if (error) throw error;
        if (active) setFilteredByCategory((data || []).map(mapRowToUi));
      } catch {
        if (active) setFilteredByCategory([]);
      }
    })();

    return () => { active = false; };
  }, [categoryFilterId, categoryRefreshVersion, mapRowToUi]);

  const filteredBooks = useMemo(() => {
    const source = filteredByCategory !== null ? filteredByCategory : books;
    const seenIds = new Set();
    let result = source.filter(book => {
      if (seenIds.has(book.id)) return false;
      seenIds.add(book.id);
      return true;
    });

    if (focusedBookId) result = result.filter(book => String(book.id) === String(focusedBookId));
    if (categoryFilterId !== null && categoryFilterId !== undefined) {
      result = result.filter(book => String(book.categoryId) === String(categoryFilterId));
    }

    if (debouncedSearchTerm) {
      const query = debouncedSearchTerm.toLowerCase();
      result = result.filter(book => {
        const category = categories.find(item => String(item.id) === String(book.categoryId));
        const categoryText = `${category?.name || ''} ${category?.description || ''}`.toLowerCase();
        return (book.title || '').toLowerCase().includes(query)
          || (book.author || '').toLowerCase().includes(query)
          || (book.description || '').toLowerCase().includes(query)
          || (book.genre || '').toLowerCase().includes(query)
          || categoryText.includes(query);
      });
    }

    if (activeFilter === 'new') result = result.filter(book => book.newRelease);
    else if (activeFilter === 'wishlist') result = result.filter(book => wishlist.includes(book.id));

    if (sortBy === 'title') result.sort((first, second) => first.title.localeCompare(second.title));
    else if (sortBy === 'author') result.sort((first, second) => first.author.localeCompare(second.author));
    else if (sortBy === 'year') result.sort((first, second) => second.year - first.year);

    return result;
  }, [books, filteredByCategory, debouncedSearchTerm, activeFilter, sortBy, wishlist, categoryFilterId, focusedBookId, categories]);

  const displayedBooks = useMemo(() => {
    const start = (currentPage - 1) * 20;
    return filteredBooks.slice(start, start + 20);
  }, [filteredBooks, currentPage]);

  const shelfView = !searchTerm.trim() && !categoryFilterId && !focusedBookId && activeFilter === 'all' && sortBy === 'default';

  const clearCategoryFilter = () => {
    setCategoryFilterId(null);
    setCategoryFilterName(null);
    setFilteredByCategory(null);
    setCurrentPage(1);
    navigate('/BookManagement', { replace: true });
  };

  const handleCategoryFilterChange = event => {
    const categoryId = event.target.value;
    if (!categoryId) {
      clearCategoryFilter();
      return;
    }

    const category = categories.find(item => String(item.id) === categoryId);
    setCategoryFilterId(categoryId);
    setCategoryFilterName(category?.name || null);
    setFilteredByCategory([]);
    setCurrentPage(1);
    navigate(`/BookManagement?category=${encodeURIComponent(categoryId)}&categoryName=${encodeURIComponent(category?.name || '')}`);
    setCategoryMenuOpen(false);
  };

  const selectedCategoryName = categoryFilterId
    ? categories.find(category => String(category.id) === String(categoryFilterId))?.name || categoryFilterName || 'Category'
    : '';

  return {
    focusedBookId,
    categoryFilterId,
    categoryFilterName,
    setCategoryFilterId,
    setCategoryFilterName,
    filteredByCategory,
    setFilteredByCategory,
    categoryMenuOpen,
    setCategoryMenuOpen,
    categoryMenuRef,
    filteredBooks,
    displayedBooks,
    shelfView,
    selectedCategoryName,
    clearCategoryFilter,
    handleCategoryFilterChange,
  };
};

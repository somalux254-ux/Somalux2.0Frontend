import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import { BOOKS_PER_PAGE } from '../useBookPanelCatalogue';
import { preloadBookCoverUrls } from '../../Admin/api';

const getCachedShelf = (key) => {
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(cached?.books)) {
      return cached.books;
    }
  } catch {}
  return [];
};

const saveShelfCache = (key, books) => {
  try {
    localStorage.setItem(key, JSON.stringify({ timestamp: Date.now(), books }));
  } catch {}
};

export const useBookPanelSectors = ({
  books,
  categories,
  mapRowToUi,
  categoryRefreshVersion,
  shelfView,
  hasMore,
  pageLoading,
  setPageLoading,
  currentPage,
  fetchAll,
  onFullPageChange,
  setShowWishlist,
}) => {
  const [activeSector, setActiveSector] = useState('all');
  const [showSectorList, setShowSectorList] = useState(false);
  const [showAllSectorPage, setShowAllSectorPage] = useState(false);
  const [sectorBooks, setSectorBooks] = useState([]);
  const [sectorLoading, setSectorLoading] = useState(false);
  const [popularBooks, setPopularBooks] = useState(() => getCachedShelf('book_popular_shelf_v1'));
  const [recentBooks, setRecentBooks] = useState(() => getCachedShelf('book_recent_shelf_v1'));
  const [sectorBookPicks, setSectorBookPicks] = useState({});
  const [selectedSectorIds, setSelectedSectorIds] = useState(null);
  const [gridSortBy, setGridSortBy] = useState('default');
  const [gridVisibleBookCount, setGridVisibleBookCount] = useState(BOOKS_PER_PAGE);
  const [visibleSectorGroupCount, setVisibleSectorGroupCount] = useState(BOOKS_PER_PAGE);
  const gridListSentinelRef = useRef(null);
  const shelfScrollSentinelRef = useRef(null);
  const loadMoreBooksRef = useRef(null);

  const visibleSectorCategories = useMemo(() => (
    categories.filter(category => category.name?.trim().toLowerCase() !== 'uncategorized')
  ), [categories]);

  const sectorGroups = useMemo(() => {
    const categoryNames = new Map(visibleSectorCategories.map(category => [String(category.id), category.name]));
    const groups = new Map();

    books.forEach(book => {
      const id = book.categoryId || 'uncategorized';
      if (String(id) === 'uncategorized') return;

      const name = categoryNames.get(String(id)) || book.genre || 'Other';
      if (!groups.has(id)) groups.set(id, { id, name, books: [] });
      groups.get(id).books.push(book);
    });

    return Array.from(groups.values()).sort((first, second) => first.name.localeCompare(second.name));
  }, [books, visibleSectorCategories]);

  const orderedSectorGroups = useMemo(() => {
    const groupsById = new Map(sectorGroups.map(group => [String(group.id), group]));
    Object.entries(sectorBookPicks).forEach(([categoryId, pickedBooks]) => {
      if (!groupsById.has(categoryId) && pickedBooks.length) {
        const category = visibleSectorCategories.find(item => String(item.id) === categoryId);
        if (category) groupsById.set(categoryId, { id: category.id, name: category.name, books: [] });
      }
    });

    const availableGroups = Array.from(groupsById.values()).map(group => {
      const pickedBooks = sectorBookPicks[String(group.id)] || [];
      const pickedIds = new Set(pickedBooks.map(book => String(book.id)));
      return {
        ...group,
        books: [...pickedBooks, ...group.books.filter(book => !pickedIds.has(String(book.id)))],
      };
    });

    if (selectedSectorIds) {
      const orderById = new Map(selectedSectorIds.map((id, index) => [id, index]));
      return availableGroups
        .sort((first, second) => {
          const firstOrder = orderById.get(String(first.id));
          const secondOrder = orderById.get(String(second.id));
          if (firstOrder !== undefined && secondOrder !== undefined) return firstOrder - secondOrder;
          if (firstOrder !== undefined) return -1;
          if (secondOrder !== undefined) return 1;
          return first.name.localeCompare(second.name);
        });
    }

    return availableGroups
      .sort((first, second) => first.name.localeCompare(second.name));
  }, [sectorBookPicks, sectorGroups, visibleSectorCategories, selectedSectorIds]);

  const visibleSectorGroups = useMemo(
    () => orderedSectorGroups.slice(0, visibleSectorGroupCount),
    [orderedSectorGroups, visibleSectorGroupCount]
  );

  useEffect(() => {
    if (!shelfView || (!showSectorList && !showAllSectorPage) || activeSector === 'all' || activeSector === 'popular') {
      setSectorBooks([]);
      setSectorLoading(false);
      return undefined;
    }

    if (String(activeSector).startsWith('default-')) {
      setSectorBooks([]);
      setSectorLoading(false);
      return undefined;
    }

    let active = true;
    setSectorBooks([]);
    setSectorLoading(true);

    supabase
      .from('books')
      .select('id, title, author, description, category_id, cover_image_url, file_url, downloads_count, pages, rating, rating_count, created_at')
      .eq('category_id', activeSector)
      .order('created_at', { ascending: false })
      .limit(1000)
      .then(({ data, error }) => {
        if (!active) return;
        setSectorBooks(error ? [] : (data || []).map(mapRowToUi));
      })
      .catch(() => {
        if (active) setSectorBooks([]);
      })
      .finally(() => {
        if (active) setSectorLoading(false);
      });

    return () => { active = false; };
  }, [activeSector, mapRowToUi, shelfView, showAllSectorPage, showSectorList]);

  useEffect(() => {
    let active = true;

    const loadSectorBookPicks = async () => {
      const { data: sectorRows, error: sectorError } = await supabase
        .from('category_sector_picks')
        .select('category_id, display_order')
        .order('display_order', { ascending: true });

      if (sectorError) {
        if (active) setSelectedSectorIds(null);
      } else if (active) {
        setSelectedSectorIds((sectorRows || []).map(row => String(row.category_id)));
      }

      const { data: pickRows, error: picksError } = await supabase
        .from('category_book_picks')
        .select('category_id, book_id, display_order')
        .order('category_id', { ascending: true })
        .order('display_order', { ascending: true });
      if (picksError) throw picksError;

      if (!pickRows?.length) {
        if (active) setSectorBookPicks({});
        return;
      }

      const bookRows = [];
      for (let offset = 0; offset < pickRows.length; offset += 500) {
        const bookIds = pickRows.slice(offset, offset + 500).map(row => row.book_id);
        const { data, error } = await supabase
          .from('books')
          .select('id, title, author, description, category_id, cover_image_url, file_url, downloads_count, pages, rating, rating_count, created_at')
          .in('id', bookIds);
        if (error) throw error;
        bookRows.push(...(data || []));
      }

      const booksById = new Map(bookRows.map(row => [String(row.id), mapRowToUi(row)]));
      const groupedPicks = {};
      pickRows.forEach(row => {
        const book = booksById.get(String(row.book_id));
        if (!book) return;
        const categoryKey = String(row.category_id);
        if (!groupedPicks[categoryKey]) groupedPicks[categoryKey] = [];
        groupedPicks[categoryKey].push(book);
      });
      if (active) setSectorBookPicks(groupedPicks);
    };

    loadSectorBookPicks().catch(() => {
      if (active) setSectorBookPicks({});
    });

    return () => { active = false; };
  }, [categoryRefreshVersion, mapRowToUi]);

  useEffect(() => {
    let active = true;

    supabase
      .from('books')
      .select('id, title, author, description, category_id, cover_image_url, file_url, downloads_count, pages, rating, rating_count, created_at, popular_order')
      .eq('is_popular', true)
      .order('popular_order', { ascending: true, nullsFirst: false })
      .order('downloads_count', { ascending: false, nullsFirst: false })
      .order('rating', { ascending: false, nullsFirst: false })
      .limit(20)
      .then(({ data, error }) => {
        if (!active) return;
        const mappedBooks = error ? [] : (data || []).map(mapRowToUi);
        setPopularBooks(mappedBooks);
        if (!error) saveShelfCache('book_popular_shelf_v1', mappedBooks);
      })
      .catch(() => {
        if (active) setPopularBooks([]);
      });

    return () => { active = false; };
  }, [mapRowToUi, categoryRefreshVersion]);

  useEffect(() => {
    let active = true;

    supabase
      .from('books')
      .select('id, title, author, description, category_id, cover_image_url, file_url, downloads_count, pages, rating, rating_count, created_at')
      .eq('is_recent', true)
      .order('created_at', { ascending: false, nullsFirst: false })
      .limit(10)
      .then(({ data, error }) => {
        if (!active) return;
        const mappedBooks = error ? [] : (data || []).map(mapRowToUi);
        setRecentBooks(mappedBooks);
        if (!error) saveShelfCache('book_recent_shelf_v1', mappedBooks);
      })
      .catch(() => {
        if (active) setRecentBooks([]);
      });

    return () => { active = false; };
  }, [mapRowToUi, categoryRefreshVersion]);

  useEffect(() => {
    const shelfBooks = [...popularBooks, ...recentBooks];
    if (shelfBooks.length) void preloadBookCoverUrls(shelfBooks);
  }, [popularBooks, recentBooks]);

  const handleLoadMore = async () => {
    if (!hasMore || pageLoading) return;
    setPageLoading(true);
    try {
      await fetchAll(false, currentPage + 1);
    } finally {
      setPageLoading(false);
    }
  };
  loadMoreBooksRef.current = handleLoadMore;

  const scrollSelectedSectorIntoView = useCallback((sectorId) => {
    requestAnimationFrame(() => {
      const tabs = document.querySelector('.book-sector-tabsBKP');
      const tab = tabs
        ? Array.from(tabs.querySelectorAll('[role="tab"]')).find(button => {
            if (sectorId === 'all') return ['All', 'Books'].includes(button.textContent?.trim());
            if (sectorId === 'popular') return button.textContent?.trim() === 'Popular';
            return String(button.dataset.sectorId || '') === String(sectorId);
          })
        : null;

      tab?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });

      if (sectorId !== 'all') {
        document.getElementById(`book-sector-shelf-${sectorId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    });
  }, []);

  const activateSector = (sectorId, openGrid = false) => {
    const normalizedSectorId = String(sectorId);
    setSectorBooks([]);
    setSectorLoading(normalizedSectorId !== 'all' && normalizedSectorId !== 'popular');
    setActiveSector(normalizedSectorId);
    setGridVisibleBookCount(BOOKS_PER_PAGE);
    setShowSectorList(openGrid);
    setShowAllSectorPage(false);
    onFullPageChange(false);
    scrollSelectedSectorIntoView(normalizedSectorId);
  };

  const handleSectorTabClick = sectorId => activateSector(sectorId, sectorId !== 'all');
  const handleOpenSectorGrid = sectorId => activateSector(sectorId, true);

  const handleOpenAllSectorPage = () => {
    setSectorBooks([]);
    setSectorLoading(false);
    setActiveSector('all');
    setShowSectorList(false);
    setShowAllSectorPage(true);
    setShowWishlist(false);
    onFullPageChange(true);
  };

  const handleOpenPopularSectorPage = () => {
    setSectorBooks([]);
    setSectorLoading(false);
    setActiveSector('popular');
    setShowSectorList(false);
    setShowAllSectorPage(true);
    setShowWishlist(false);
    onFullPageChange(true);
  };

  const handleAllSectorPageSelect = sectorId => {
    const normalizedSectorId = String(sectorId);
    if (normalizedSectorId === 'all') {
      handleOpenAllSectorPage();
      return;
    }

    setSectorBooks([]);
    setSectorLoading(normalizedSectorId !== 'popular');
    setActiveSector(normalizedSectorId);
    setShowSectorList(false);
  };

  const handleBackToAllBooks = useCallback(() => {
    setActiveSector('all');
    setSectorBooks([]);
    setSectorLoading(false);
    setGridVisibleBookCount(BOOKS_PER_PAGE);
    setShowSectorList(false);
    setShowAllSectorPage(false);
    onFullPageChange(false);
    scrollSelectedSectorIntoView('all');
  }, [onFullPageChange, scrollSelectedSectorIntoView]);

  const selectedSectorBooks = useMemo(() => {
    if (activeSector === 'popular') return popularBooks;
    if (activeSector === 'all') return books;
    const matchingGroup = sectorGroups.find(group => String(group.id) === String(activeSector));
    const sectorBooksList = sectorBooks.length > 0 ? sectorBooks : matchingGroup?.books || [];
    const pickedBooks = sectorBookPicks[String(activeSector)] || [];
    const pickedIds = new Set(pickedBooks.map(book => String(book.id)));
    return [...pickedBooks, ...sectorBooksList.filter(book => !pickedIds.has(String(book.id)))];
  }, [activeSector, popularBooks, books, sectorBooks, sectorGroups, sectorBookPicks]);

  useEffect(() => {
    setGridVisibleBookCount(BOOKS_PER_PAGE);
    setVisibleSectorGroupCount(BOOKS_PER_PAGE);
  }, [activeSector, showSectorList]);

  useEffect(() => {
    const sentinel = gridListSentinelRef.current;
    if (!showSectorList || !sentinel || sectorLoading || pageLoading) return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      if (gridVisibleBookCount < selectedSectorBooks.length) {
        setGridVisibleBookCount(count => Math.min(count + BOOKS_PER_PAGE, selectedSectorBooks.length));
      } else if ((activeSector === 'all' || activeSector === 'popular') && hasMore) {
        loadMoreBooksRef.current?.();
      }
    }, { rootMargin: '0px 0px 120px' });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [activeSector, gridVisibleBookCount, hasMore, pageLoading, sectorLoading, selectedSectorBooks.length, showSectorList]);

  useEffect(() => {
    const sentinel = shelfScrollSentinelRef.current;
    const hasUnshownSectorGroups = visibleSectorGroupCount < orderedSectorGroups.length;
    if (!shelfView || showSectorList || showAllSectorPage || !sentinel
      || (!hasMore && !hasUnshownSectorGroups) || pageLoading) return undefined;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      if (visibleSectorGroupCount < orderedSectorGroups.length) {
        setVisibleSectorGroupCount(count => Math.min(count + BOOKS_PER_PAGE, orderedSectorGroups.length));
      } else if (hasMore) {
        loadMoreBooksRef.current?.();
      }
    }, { rootMargin: '0px 0px 120px' });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, orderedSectorGroups.length, pageLoading, shelfView, showAllSectorPage, showSectorList, visibleSectorGroupCount]);

  return {
    activeSector,
    setActiveSector,
    showSectorList,
    setShowSectorList,
    showAllSectorPage,
    setShowAllSectorPage,
    sectorBooks,
    setSectorBooks,
    sectorLoading,
    setSectorLoading,
    popularBooks,
    setPopularBooks,
    recentBooks,
    sectorBookPicks,
    selectedSectorIds,
    gridSortBy,
    setGridSortBy,
    gridVisibleBookCount,
    setGridVisibleBookCount,
    gridListSentinelRef,
    shelfScrollSentinelRef,
    visibleSectorCategories,
    sectorGroups,
    orderedSectorGroups,
    visibleSectorGroups,
    selectedSectorBooks,
    handleLoadMore,
    handleSectorTabClick,
    handleOpenSectorGrid,
    handleOpenAllSectorPage,
    handleOpenPopularSectorPage,
    handleAllSectorPageSelect,
    handleBackToAllBooks,
    scrollSelectedSectorIntoView,
  };
};

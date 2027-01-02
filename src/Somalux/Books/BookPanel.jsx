// src/BookPanel.jsx
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from './supabaseClient';
import './BookPanel.css';
import { useReaderAudio } from '../Services/ReaderAudioContext';
import '../Admin/admin.css';
import { useNavigate, useLocation } from 'react-router-dom';
import { getBookSignedUrl } from '../Admin/api';
import { fetchCategories } from '../Category/categoryApi';
import { syncGitHubBooks } from '../Admin/GitHub/githubFolderImportApi';
import { popBackAction, pushBackAction } from '../Services/backNavigation';
import { mergeBookCategories } from '../Category/defaultBookCategories';
import { BookPanelControls } from './BookPanelControls/BookPanelControls';
import { BookPanelSectorContent } from './BookPanelSectorContent/BookPanelSectorContent';
import { BookPanelWishlist } from './BookPanelWishlist/BookPanelWishlist';
import { BookPanelBookCard } from './BookCard/BookCard';
import { useBookPanelSectors } from './Bookshelves/useBookPanelSectors';
import { useBookPanelCatalogue } from './useBookPanelCatalogue';
import { useBookPanelFiltering } from './useBookPanelFiltering';
import { useBookPanelSession } from './useBookPanelSession';
import { BookPanelStatusOverlays } from './BookPanelStatusOverlays/BookPanelStatusOverlays';
import { BookDetails } from './BookDetails/BookDetails';
import { recordCurrentlyReading } from '../../utils/currentlyReadingBooks';
import { getCachedPersistentPdfSource, savePersistentPdf } from '../../utils/persistentPdfCache';

export const BookPanel = ({ demoMode = false, headerSearchTerm, onHeaderSearchChange, onFullPageChange = () => {} }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, loadingUser } = useBookPanelSession();
  const [localSearchTerm, setLocalSearchTerm] = useState('');
  const searchTerm = headerSearchTerm ?? localSearchTerm;
  const searchTermRef = useRef(searchTerm);
  searchTermRef.current = searchTerm;
  const setSearchTerm = useCallback((value) => {
    const nextTerm = typeof value === 'function' ? value(searchTermRef.current) : value;
    setLocalSearchTerm(nextTerm);
    onHeaderSearchChange?.(nextTerm);
  }, [onHeaderSearchChange]);
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [selectedBook, setSelectedBook] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [showWishlist, setShowWishlist] = useState(false);
  const [welcomeMessage, setWelcomeMessage] = useState(demoMode);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(() => Boolean(location.state?.reopenAuth));
  const [authAction, setAuthAction] = useState(() => location.state?.authAction || 'action');
  const [openingBookId, setOpeningBookId] = useState(null);
  const [readerOpenError, setReaderOpenError] = useState('');
  const [offlineSaveState, setOfflineSaveState] = useState('idle');
  const [offlineSaveError, setOfflineSaveError] = useState('');
  const [categoryRefreshVersion, setCategoryRefreshVersion] = useState(0);
  const [categories, setCategories] = useState([]);
  const initialBooksLoadRef = useRef(false);
  const syncedGitHubBooksForUserRef = useRef(null);
  const previousSearchTermRef = useRef('');
  const refreshCatalogRef = useRef(null);
  const { openReader, closeReaderView, isReaderOpen } = useReaderAudio();

  // Simple network error modal state
  const [showNetworkModal, setShowNetworkModal] = useState(false);
  const [networkRetryPage, setNetworkRetryPage] = useState(1);

  const loadBookCategories = useCallback(async () => {
    return fetchCategories();
  }, []);

  const {
    books,
    setBooks,
    setLoading,
    currentPage,
    setCurrentPage,
    currentPageRef,
    pageLoading,
    setPageLoading,
    hasMore,
    clearSearchCaches,
    clearBookCaches,
    mapRowToUi,
    fetchReadingBooksByIds,
    fetchAll,
    fetchSearch,
    fetchSearchRef,
  } = useBookPanelCatalogue({ categories, setNetworkRetryPage, setShowNetworkModal });

  refreshCatalogRef.current = async () => {
    await clearBookCaches();
    setCategories(await loadBookCategories());
    setCategoryRefreshVersion(version => version + 1);
    if (searchTermRef.current.trim().length >= 2) {
      setCurrentPage(1);
      await fetchSearchRef.current?.(searchTermRef.current.trim(), 1);
    } else {
      await fetchAll(true, currentPageRef.current);
    }
  };

  // ⚡ Debounce search term to avoid excessive filtering on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
      setCurrentPage(1); // Reset to page 1 on search
    }, 300); // 300ms debounce delay

    return () => clearTimeout(timer);
  }, [searchTerm, setCurrentPage]);

  useEffect(() => {
    let mounted = true;
    const refreshCategories = () => {
      loadBookCategories()
        .then(merged => {
          if (!mounted) return;
          clearSearchCaches();
          setCategories(merged);
        })
        .catch(() => {
          if (mounted) setCategories(mergeBookCategories([]));
        });
    };

    refreshCategories();
    let channel = null;
    try {
      channel = supabase
        .channel('public:categories')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, refreshCategories)
        .subscribe();
    } catch {}

    return () => {
      mounted = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [clearSearchCaches, loadBookCategories]);

/*************  ✨ Windsurf Command ⭐  *************/
/**
 * Retrieves a cached page of books from localStorage.
 * @param {number} page The page number to retrieve.
 * @returns {null|object[]} The cached page of books, or null if it does not exist or has expired.
 */
/*******  4b59b5d0-5dd5-4852-b3b1-1400d5e8e97c  *******/
  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = localStorage.getItem('bookWishlist');
      return saved ? JSON.parse(saved) : [];
    } catch (error) {
      return [];
    }
  });

  const {
    categoryFilterId,
    categoryMenuOpen,
    setCategoryMenuOpen,
    categoryMenuRef,
    displayedBooks,
    shelfView,
    selectedCategoryName,
    clearCategoryFilter,
    handleCategoryFilterChange,
  } = useBookPanelFiltering({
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
    locationSearch: location.search,
    navigate,
  });

  // The book catalogue is public, so load it independently of authentication.
  useEffect(() => {
    if (showAuthModal) return;
    if (initialBooksLoadRef.current) return;
    initialBooksLoadRef.current = true;
    fetchAll();
  }, [showAuthModal, fetchAll]);

  useEffect(() => {
    const userIsAdmin = ['admin', 'super_admin'].includes(String(user?.role || '').toLowerCase())
      || ['campuslives254@gmail.com', 'paltechsomalux@gmail.com', 'eliblearning@gmail.com']
        .includes(String(user?.email || '').toLowerCase());
    if (!user?.id || !userIsAdmin || syncedGitHubBooksForUserRef.current === user.id) return undefined;
    syncedGitHubBooksForUserRef.current = user.id;
    let mounted = true;

    (async () => {
      try {
        await syncGitHubBooks();
        if (!mounted) return;
        await clearBookCaches();
        setCategories(await loadBookCategories());
        setCategoryRefreshVersion(version => version + 1);
        if (searchTerm.trim().length >= 2) {
          setCurrentPage(1);
          await fetchSearchRef.current?.(searchTerm.trim(), 1);
        } else {
          await fetchAll(true, 1);
        }
      } catch {
      }
    })();

    return () => { mounted = false; };
  }, [user?.id, user?.email, user?.role, clearBookCaches, fetchAll, fetchSearchRef, loadBookCategories, searchTerm, setCurrentPage]);

  // Initial load + realtime subscription with polling fallback
  useEffect(() => {
    if (showAuthModal) return undefined;
    let active = true;
    let poller = null;
    let channel = null;
    const stopPolling = () => {
      if (!poller) return;
      clearInterval(poller);
      poller = null;
    };
    const startPolling = () => {
      if (poller) return;
      poller = setInterval(() => {
        refreshCatalogRef.current?.().catch(() => {});
      }, 30 * 1000);
    };
    startPolling();

    try {
      channel = supabase
        .channel('public:books')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'books' }, () => {
          refreshCatalogRef.current?.().catch(() => {});
        })
        .subscribe((status) => {
          if (!active) return;
          if (status === 'SUBSCRIBED') stopPolling();
          else startPolling();
        });
    } catch (err) {
      channel = null;
    }

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
      stopPolling();
    };
  }, [user?.id, loadingUser, showAuthModal]);

  useEffect(() => {
    try {
      localStorage.setItem('bookWishlist', JSON.stringify(wishlist));
      // Notify other components (especially Profile.js) that wishlist changed
      try {
        window.dispatchEvent(new CustomEvent('wishlistChanged', { detail: { count: wishlist.length, updatedAt: Date.now() } }));
      } catch (err) {}
    } catch  {
    }
  }, [wishlist]);

  // Disable initial animations until after first mount to prevent flicker
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => { setIsMounted(true); }, []);

  // Debounced search effect: when searchTerm changes, perform server-side search
  useEffect(() => {
    const term = (searchTerm || '').trim();

    if (!term) {
      // The initial catalogue load already handles an empty search.
      if (previousSearchTermRef.current) fetchAll(true, 1);
      previousSearchTermRef.current = '';
      return;
    }

    previousSearchTermRef.current = term;

    const id = setTimeout(() => {
      // For short terms (<2) avoid querying
      if (term.length < 2) return;
      fetchSearch(term, 1);
    }, 300);

    return () => clearTimeout(id);
  }, [searchTerm, categories, fetchAll, fetchSearch]);

  const viewBookDetails = async (book) => {
    if (!requireAuth('view')) return;
    setSelectedBook(book);
    setReaderOpenError('');
    setOfflineSaveState('checking');
    setOfflineSaveError('');
    setWelcomeMessage(false);

    // Warm the signed URL while the details modal is open so Read is immediate.
    if (navigator.onLine) getBookSignedUrl(book.id).catch(() => {});
  };

  useEffect(() => {
    if (!selectedBook?.id) {
      setOfflineSaveState('idle');
      return undefined;
    }

    let active = true;
    let hideTimer;
    setOfflineSaveState('checking');
    const bookId = selectedBook.id;
    const cacheKey = `book:${bookId}`;
    const showSavedStatus = () => {
      setOfflineSaveState('saved');
      hideTimer = window.setTimeout(() => {
        if (active) setOfflineSaveState('hidden');
      }, 4000);
    };

    (async () => {
      try {
        const cachedUrl = await getCachedPersistentPdfSource(cacheKey);
        if (!active) return;
        if (cachedUrl) {
          showSavedStatus();
          return;
        }

        setOfflineSaveState('saving');
        setOfflineSaveError('');
        const signedUrl = await getBookSignedUrl(bookId);
        const saved = await savePersistentPdf(cacheKey, signedUrl);
        if (!saved) throw new Error('Offline storage is unavailable on this device');
        if (active) showSavedStatus();
      } catch (error) {
        if (!active) return;
        setOfflineSaveState('error');
        setOfflineSaveError(error.message || 'Could not save this book offline');
      }
    })();

    return () => {
      active = false;
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [selectedBook?.id]);

  const toggleFilters = () => {
    setShowFilters(prev => !prev);
  };

  const handleFilterChange = (filter) => {
    setActiveFilter(filter);
    setShowFilters(false);
    setCurrentPage(1);
    setWelcomeMessage(false);
  };

  const handleSortChange = (sort) => {
    setSortBy(sort);
    setShowFilters(false);
    setCurrentPage(1);
  };

  const closeDetails = () => {
    setSelectedBook(null);
  };

  const requireAuth = (action) => {
    // Don't show modal while auth is loading - wait for verification
    if (loadingUser) {
      return false;
    }
    if (!user) {
      setAuthAction(action);
      setShowAuthModal(true);
      return false;
    }
    return true;
  };

  const {
    activeSector,
    showSectorList,
    showAllSectorPage,
    sectorLoading,
    popularBooks,
    setPopularBooks,
    recentBooks,
    sectorBookPicks,
    gridSortBy,
    setGridSortBy,
    gridVisibleBookCount,
    setGridVisibleBookCount,
    gridListSentinelRef,
    shelfScrollSentinelRef,
    visibleSectorCategories,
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
  } = useBookPanelSectors({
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
  });

  const handleNativeBack = useCallback(() => {
    if (isReaderOpen) {
      closeReaderView();
      return;
    }
    if (selectedBook) {
      setSelectedBook(null);
      return;
    }
    if (showAllSectorPage || showSectorList) handleBackToAllBooks();
  }, [closeReaderView, handleBackToAllBooks, isReaderOpen, selectedBook, showAllSectorPage, showSectorList]);

  useEffect(() => {
    if (!selectedBook && !isReaderOpen && !showSectorList && !showAllSectorPage) return undefined;

    pushBackAction(handleNativeBack);
    return () => popBackAction(handleNativeBack);
  }, [handleNativeBack, selectedBook, isReaderOpen, showSectorList, showAllSectorPage]);

  const toggleWishlist = (bookId) => {
    setWishlist(prev => {
      const newWishlist = prev.includes(bookId)
        ? prev.filter(id => id !== bookId)
        : [...prev, bookId];
      return newWishlist;
    });
    // Emit custom event so Profile.js can update
    try {
      window.dispatchEvent(new CustomEvent('wishlistChanged', { detail: { updatedAt: Date.now() } }));
    } catch (err) {}
  };

  const handleReadClick = async () => {
    if (!requireAuth('read')) return;

    const book = selectedBook;
    if (!book?.id) {
      setReaderOpenError('This book is missing its library record.');
      return;
    }

    setOpeningBookId(book.id);
    setReaderOpenError('');

    try {
      const cachedPdfUrl = await getCachedPersistentPdfSource(`book:${book.id}`);
      if (cachedPdfUrl) {
        recordCurrentlyReading(user?.id, book);
        openReader({ ...book, downloadUrl: cachedPdfUrl });
        return;
      }

      const signedUrl = await getBookSignedUrl(book.id);
      if (!signedUrl) throw new Error('Book PDF URL is unavailable');

      recordCurrentlyReading(user?.id, book);
      openReader({ ...book, downloadUrl: signedUrl });
    } catch (error) {
      console.error('Failed to prepare book for reading:', error);
      setReaderOpenError('Could not open this book. Check your connection and try again.');
    } finally {
      setOpeningBookId(null);
    }
  };


  const wishlistBooks = useMemo(() => {
    return books.filter(book => wishlist.includes(book.id));
  }, [books, wishlist]);

  const renderBookCard = (book, index = 0, options = {}) => {
    const shelfMode = options.popularSlotIndex !== undefined
      ? 'popular'
      : options.recentSlotIndex !== undefined
        ? 'recent'
        : options.readingSlotIndex !== undefined
          ? 'reading'
          : null;
    const slotIndex = shelfMode === 'popular'
      ? options.popularSlotIndex
      : shelfMode === 'recent'
        ? options.recentSlotIndex
        : shelfMode === 'reading'
          ? options.readingSlotIndex
          : index;
    const cardKey = shelfMode
      ? `${shelfMode}-slot-${slotIndex}`
      : book.__isCarouselClone ? `${book.id}-carousel-clone` : book.id;

    return (
      <BookPanelBookCard
        key={cardKey}
        book={book}
        index={index}
        options={options}
        onOpen={viewBookDetails}
        searchTerm={debouncedSearchTerm}
      />
    );
  };

  const [populatedSectorIds, setPopulatedSectorIds] = useState(() => new Set());

  useEffect(() => {
    let active = true;

    const normalizeCategoryValue = value => String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ');

    const loadPopulatedSectorIds = async () => {
      const ids = new Set();
      const pageSize = 1000;

      for (let offset = 0; offset < 50000; offset += pageSize) {
        const { data, error } = await supabase
          .from('books')
          .select('category_id')
          .not('category_id', 'is', null)
          .range(offset, offset + pageSize - 1);

        if (error || !data?.length) break;
        data.forEach(row => {
          if (row.category_id == null) return;
          const directId = String(row.category_id);
          ids.add(directId);

          const normalizedValue = normalizeCategoryValue(directId);
          categories.forEach(category => {
            if (normalizeCategoryValue(category.name) === normalizedValue) {
              ids.add(String(category.id));
            }
          });
        });
        if (data.length < pageSize) break;
      }

      if (active) setPopulatedSectorIds(ids);
    };

    loadPopulatedSectorIds();
    return () => { active = false; };
  }, [categoryRefreshVersion, categories]);

  const sortedSelectedSectorBooks = useMemo(() => {
    const pickedBooks = sectorBookPicks[String(activeSector)] || [];
    const pickedIds = new Set(pickedBooks.map(book => String(book.id)));
    const remainingBooks = selectedSectorBooks.filter(book => !pickedIds.has(String(book.id)));

    if (gridSortBy === 'title') {
      return [...pickedBooks, ...remainingBooks.sort((a, b) => (a.title || '').localeCompare(b.title || ''))];
    }
    if (gridSortBy === 'author') {
      return [...pickedBooks, ...remainingBooks.sort((a, b) => (a.author || '').localeCompare(b.author || ''))];
    }
    if (gridSortBy === 'year') {
      return [...pickedBooks, ...remainingBooks.sort((a, b) => (b.year || 0) - (a.year || 0))];
    }
    return selectedSectorBooks;
  }, [activeSector, gridSortBy, selectedSectorBooks, sectorBookPicks]);

  const searchMatchedSectorIds = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (query.length < 2) return [];

    return visibleSectorCategories
      .filter(category => populatedSectorIds.has(String(category.id)))
      .filter(category => `${category.name || ''} ${category.description || ''}`.toLowerCase().includes(query))
      .map(category => String(category.id));
  }, [populatedSectorIds, searchTerm, visibleSectorCategories]);

  const handleSearchSectorSelect = sectorId => {
    setSearchTerm('');
    handleSectorTabClick(sectorId);
  };

  return (
    <div className={`containerBKP${showAllSectorPage ? ' containerBKP--full-page' : ''}`}>
      <style>{`
        .containerBKP{padding-left:12px;padding-right:12px}
        .headerBKP{margin-bottom:0}
        .controlsBKP{margin-bottom:0.5rem;margin-top:-0.5rem}
        @media (max-width: 768px){
          .containerBKP{padding-left:8px;padding-right:8px}
          .controlsBKP{padding-left:0;padding-right:0}
          .search-containerBKP{padding-left:0;padding-right:0}
          .filter-wrapperBKP{gap:8px}
          .modal-contentBKP{margin-left:8px;margin-right:8px;width:calc(100% - 16px)}
          .recommendations-panelBKP,.wishlist-panelBKP{left:8px;right:8px;width:calc(100% - 16px)}
        }
        @media (max-width: 420px){
          .containerBKP{padding-left:6px;padding-right:6px}
          .modal-contentBKP{margin-left:6px;margin-right:6px;width:calc(100% - 12px)}
          .recommendations-panelBKP,.wishlist-panelBKP{left:6px;right:6px;width:calc(100% - 16px)}
          .titleBKP{font-size:1.1rem}
          .controlsBKP{padding-left:0;padding-right:0}
        }
        .containerBKP--full-page{padding-left:0!important;padding-right:0!important}
      `}</style>

      <BookPanelStatusOverlays
        showNetworkModal={showNetworkModal}
        setShowNetworkModal={setShowNetworkModal}
        setLoading={setLoading}
        fetchAll={fetchAll}
        networkRetryPage={networkRetryPage}
        welcomeMessage={welcomeMessage}
        setWelcomeMessage={setWelcomeMessage}
        isMounted={isMounted}
      />

      <BookPanelControls
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        setWelcomeMessage={setWelcomeMessage}
        categoryFilterId={categoryFilterId}
        selectedCategoryName={selectedCategoryName}
        clearCategoryFilter={clearCategoryFilter}
        categoryMenuOpen={categoryMenuOpen}
        setCategoryMenuOpen={setCategoryMenuOpen}
        categoryMenuRef={categoryMenuRef}
        categories={visibleSectorCategories
          .filter(category => populatedSectorIds.has(String(category.id)))
          .slice()
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }))}
        handleCategoryFilterChange={handleCategoryFilterChange}
        toggleFilters={toggleFilters}
        showFilters={showFilters}
        activeFilter={activeFilter}
        handleFilterChange={handleFilterChange}
        sortBy={sortBy}
        handleSortChange={handleSortChange}
      />

      <BookPanelWishlist
        wishlist={wishlist}
        showWishlist={showWishlist}
        setShowWishlist={setShowWishlist}
        wishlistBooks={wishlistBooks}
        viewBookDetails={viewBookDetails}
        debouncedSearchTerm={debouncedSearchTerm}
      />

      <BookPanelSectorContent
        shelfView={shelfView}
        showAllSectorPage={showAllSectorPage}
        activeSector={activeSector}
        books={books}
        categories={visibleSectorCategories}
        populatedSectorIds={populatedSectorIds}
        handleSectorTabClick={handleSectorTabClick}
        handleOpenAllSectorPage={handleOpenAllSectorPage}
        sectorLoading={sectorLoading}
        user={user}
        renderBookCard={renderBookCard}
        fetchReadingBooksByIds={fetchReadingBooksByIds}
        popularBooks={popularBooks}
        setPopularBooks={setPopularBooks}
        handleOpenPopularSectorPage={handleOpenPopularSectorPage}
        recentBooks={recentBooks}
        orderedSectorGroups={visibleSectorGroups}
        hasMoreSectorGroups={visibleSectorGroups.length < orderedSectorGroups.length}
        handleOpenSectorGrid={handleOpenSectorGrid}
        showSectorList={showSectorList}
        hasMore={hasMore}
        shelfScrollSentinelRef={shelfScrollSentinelRef}
        gridSortBy={gridSortBy}
        setGridSortBy={setGridSortBy}
        setGridVisibleBookCount={setGridVisibleBookCount}
        sortedSelectedSectorBooks={sortedSelectedSectorBooks}
        gridVisibleBookCount={gridVisibleBookCount}
        selectedSectorBooks={selectedSectorBooks}
        pageLoading={pageLoading}
        gridListSentinelRef={gridListSentinelRef}
        selectedSectorCategories={visibleSectorCategories.filter(category => populatedSectorIds.has(String(category.id)))}
        handleBackToAllBooks={handleBackToAllBooks}
        handleAllSectorPageSelect={handleAllSectorPageSelect}
        viewBookDetails={viewBookDetails}
        handleLoadMore={handleLoadMore}
        displayedBooks={displayedBooks}
        searchMatchedSectorIds={searchMatchedSectorIds}
        onSearchSectorSelect={handleSearchSectorSelect}
      />

      <BookDetails
        selectedBook={selectedBook}
        closeDetails={closeDetails}
        wishlist={wishlist}
        toggleWishlist={toggleWishlist}
        handleReadClick={handleReadClick}
        openingBookId={openingBookId}
        readerOpenError={readerOpenError}
        offlineSaveState={offlineSaveState}
        offlineSaveError={offlineSaveError}
        showAuthModal={showAuthModal}
        setShowAuthModal={setShowAuthModal}
        authAction={authAction}
        showSubscriptionModal={showSubscriptionModal}
        setShowSubscriptionModal={setShowSubscriptionModal}
        user={user}
      />
    </div>
  );
};


// src/BookPanel.jsx
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from './supabaseClient';
import { initializeSession, setupAuthListener } from '../../auth/sessionManager';
import { Download } from '../Downloads/Download';
import { FiChevronRight, FiX, FiBookmark } from 'react-icons/fi';
import { motion, AnimatePresence } from 'framer-motion';
import './BookPanel.css';
import { useReaderAudio } from '../Services/ReaderAudioContext';
import '../Admin/Admin.css';
import { useNavigate, useLocation } from 'react-router-dom';
import { booksCache } from '../../utils/cacheManager';
import { perfOptimizer } from '../../utils/performanceOptimizer';
import { indexedDBCache } from '../../utils/indexedDBCache';
import { fetchBooksOptimized } from '../../utils/optimizedQueries';
import { getBookSignedUrl } from '../Admin/api';
import { highlightSearchText } from './bookPanelUtils';
import { BookCoverImage } from './BookCoverImage';
import { fetchCategories } from '../Category/categoryApi';
import { syncGitHubBooks } from '../Admin/GitHub/githubFolderImportApi';
import { popBackAction, pushBackAction } from '../Services/backNavigation';
import { mergeBookCategories } from '../Category/defaultBookCategories';
import { BookSectorPage } from './BookSectorPage';
import { DisplayBooks } from './DisplayBooks';
import { ReadingSection } from './ReadingSection';
import { BookPanelControls } from './BookPanelControls';
import { BookPanelShelves } from './BookPanelShelves';
import { BookDetailsModal } from './BookDetailsModal';
import { recordCurrentlyReading } from '../../utils/currentlyReadingBooks';

export const BookPanel = ({ demoMode = false, headerSearchTerm, onHeaderSearchChange, onFullPageChange = () => {} }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [books, setBooks] = useState([]);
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
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageLoading, setPageLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const BOOKS_PER_PAGE = 20;
  const [selectedBook, setSelectedBook] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [showWishlist, setShowWishlist] = useState(false);
  const [welcomeMessage, setWelcomeMessage] = useState(demoMode);
  const [user, setUser] = useState(null);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(() => Boolean(location.state?.reopenAuth));
  const [authAction, setAuthAction] = useState(() => location.state?.authAction || 'action');
  const [loadingUser, setLoadingUser] = useState(true);
  const [openingBookId, setOpeningBookId] = useState(null);
  const [focusedBookId, setFocusedBookId] = useState(null);
  const [categoryFilterId, setCategoryFilterId] = useState(null);
  const [categoryFilterName, setCategoryFilterName] = useState(null);
  const [filteredByCategory, setFilteredByCategory] = useState(null);
  const [categoryRefreshVersion, setCategoryRefreshVersion] = useState(0);
  const [categories, setCategories] = useState([]);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const categoryMenuRef = useRef(null);
  const [activeSector, setActiveSector] = useState('all');
  const [showSectorList, setShowSectorList] = useState(false);
  const [showAllSectorPage, setShowAllSectorPage] = useState(false);
  const [sectorBooks, setSectorBooks] = useState([]);
  const [sectorLoading, setSectorLoading] = useState(false);
  const [popularBooks, setPopularBooks] = useState([]);
  const [recentBooks, setRecentBooks] = useState([]);
  const [sectorBookPicks, setSectorBookPicks] = useState({});
  const [selectedSectorIds, setSelectedSectorIds] = useState(null);
  const [gridSortBy, setGridSortBy] = useState('default');
  const [gridVisibleBookCount, setGridVisibleBookCount] = useState(8);
  const gridListSentinelRef = useRef(null);
  const shelfScrollSentinelRef = useRef(null);
  const initialBooksLoadRef = useRef(false);
  const syncedGitHubBooksForUserRef = useRef(null);
  const previousSearchTermRef = useRef('');
  const booksFetchesRef = useRef(new Map());
  const fetchSearchRef = useRef(null);
  const { openReader, closeReaderView, isReaderOpen } = useReaderAudio();

  const [showNetworkModal, setShowNetworkModal] = useState(false);
  const [networkRetryPage, setNetworkRetryPage] = useState(1);
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

  const loadBookCategories = useCallback(async () => fetchCategories(), []);

  const clearSearchCaches = useCallback(() => {
    try {
      const keysToRemove = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key?.startsWith('search_cache_')) keysToRemove.push(key);
      }
      keysToRemove.forEach(key => localStorage.removeItem(key));
    } catch {}
  }, []);

  const booksRef = useRef(books);
  booksRef.current = books;
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;

  const withQueryTimeout = useCallback(async (promise, timeoutMs = 15000, message = 'Query timed out') => {
    let timeoutId = null;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(message)), timeoutMs);
    });
    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setDebouncedSearchTerm('');
      setSearchTerm('');
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, user, setSearchTerm]);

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

  useEffect(() => {
    const closeCategoryMenu = (event) => {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(event.target)) {
        setCategoryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeCategoryMenu);
    return () => document.removeEventListener('mousedown', closeCategoryMenu);
  }, []);

  const getCachedPageEntry = useCallback((page) => {
    try {
      const raw = localStorage.getItem(`books_page_v2_${page}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.data) || parsed.data.length === 0 || !parsed.ts) {
        if (parsed) localStorage.removeItem(`books_page_${page}`);
        return null;
      }
      if (Date.now() - parsed.ts > CACHE_TTL_MS) {
        localStorage.removeItem(`books_page_${page}`);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }, [CACHE_TTL_MS]);

  const setCachedPage = useCallback((page, data, hasMore = data.length >= BOOKS_PER_PAGE) => {
    try {
      localStorage.setItem(`books_page_v2_${page}`, JSON.stringify({ ts: Date.now(), data, hasMore }));
      const pages = JSON.parse(localStorage.getItem('books_pages_loaded') || '[]');
      if (!pages.includes(page)) {
        const next = [...pages, page].sort((a, b) => a - b);
        localStorage.setItem('books_pages_loaded', JSON.stringify(next));
      }
    } catch {}
  }, [BOOKS_PER_PAGE]);

  const getSearchCachedPage = useCallback((term, page) => {
    try {
      const key = `search_cache_${term.trim().toLowerCase()}_page_${page}`;
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      if (!cached?.ts || !Array.isArray(cached.data) || cached.data.length === 0 || Date.now() - cached.ts > CACHE_TTL_MS) {
        if (cached) localStorage.removeItem(key);
        return null;
      }
      return cached;
    } catch {
      return null;
    }
  }, [CACHE_TTL_MS]);

  const setSearchCachedPage = useCallback((term, page, data, hasMore) => {
    try {
      const key = `search_cache_${term.trim().toLowerCase()}_page_${page}`;
      localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data, hasMore }));
    } catch {}
  }, []);

  const clearBookCaches = useCallback(async () => {
    try { booksCache.clear(); } catch {}
    try { perfOptimizer.clearAll(); } catch {}
    await indexedDBCache.clearBooks?.();
    try {
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (key === 'books_pages_loaded' || key.startsWith('books_page_') || key.startsWith('search_cache_')) keysToRemove.push(key);
      }
      keysToRemove.forEach(key => localStorage.removeItem(key));
    } catch {}
  }, []);

  const [wishlist, setWishlist] = useState(() => {
    try { return JSON.parse(localStorage.getItem('bookWishlist')) || []; } catch { return []; }
  });

  const modalStyles = useMemo(() => ({
    overlay: { position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.6)', zIndex: 1100 },
    modal: { width: 360, background: '#0b1220', color: '#e6eef7', padding: 20, borderRadius: 8, boxShadow: '0 8px 30px rgba(0,0,0,0.6)', textAlign: 'center' },
    title: { margin: 0, marginBottom: 8 },
    description: { margin: 0, marginBottom: 18, color: '#9ca3af' },
    buttonGroup: { display: 'flex', gap: 8, justifyContent: 'center' },
    loadingContainer: { minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' },
    loadingText: { color: '#6b7280', fontSize: 14 },
    paginationContainer: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', marginTop: '24px', marginBottom: '20px' },
    paginationText: { fontSize: '13px', fontWeight: '500', color: '#666', minWidth: '80px', textAlign: 'center' },
  }), []);

  const mapRowToUi = useCallback((row) => {
    const created = row.created_at ? new Date(row.created_at) : null;
    const daysSinceCreation = created ? (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24) : Infinity;
    const isNew = daysSinceCreation <= 14;
    const rating = row.rating !== null && row.rating !== undefined ? row.rating : 0;
    const filePath = row.file_url || '';
    const ext = filePath.split('.').pop()?.toLowerCase() || 'pdf';
    const coverImage = row.cover_image_url || row.cover_url || null;
    return {
      id: row.id,
      title: row.title || '',
      author: row.author || '',
      description: row.description || '',
      categoryId: row.category_id ? String(row.category_id) : null,
      genre: row.categories?.name || row.category?.name || 'Uncategorized',
      year: row.year || null,
      language: row.language || 'Unknown',
      isbn: row.isbn || '',
      bookImage: coverImage,
      rating,
      downloads: row.downloads_count || 0,
      newRelease: isNew,
      createdAt: row.created_at || null,
      filePath,
      fileFormat: ext,
      pages: row.pages || 0,
      publisher: row.publisher || 'N/A',
    };
  }, []);

  const fetchReadingBooksByIds = useCallback(async (ids) => {
    const { data, error } = await supabase
      .from('books')
      .select('id, title, author, description, category_id, cover_image_url, cover_url, file_url, downloads_count, pages, rating, created_at, year, language, isbn, publisher')
      .in('id', ids);
    if (error) return [];
    return (data || []).map(mapRowToUi);
  }, [mapRowToUi]);

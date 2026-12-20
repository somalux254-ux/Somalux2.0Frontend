import { useCallback, useEffect, useRef, useState } from 'react';
import { preloadBookCoverUrls } from '../Admin/api';
import { supabase } from './supabaseClient';
import { booksCache } from '../../utils/cacheManager';
import { perfOptimizer } from '../../utils/performanceOptimizer';
import { indexedDBCache } from '../../utils/indexedDBCache';
import { fetchBooksOptimized } from '../../utils/optimizedQueries';

export const BOOKS_PER_PAGE = 10;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const PAGE_CACHE_SIZE_KEY = 'catalogue_page_size_v2';
const PAGE_CACHE_VERSION = '10-exact-count';

const getInitialCachedPage = () => {
  try {
    if (typeof window === 'undefined' || window.localStorage.getItem(PAGE_CACHE_SIZE_KEY) !== PAGE_CACHE_VERSION) return null;
    const cached = JSON.parse(window.localStorage.getItem('books_page_v3_1') || 'null');
    if (!Array.isArray(cached?.data) || cached.data.length === 0 || !cached.ts || Date.now() - cached.ts > CACHE_TTL_MS) return null;
    return cached;
  } catch {
    return null;
  }
};

export const useBookPanelCatalogue = ({ categories, setNetworkRetryPage, setShowNetworkModal }) => {
  const [initialCachedPage] = useState(getInitialCachedPage);
  const [books, setBooks] = useState(() => initialCachedPage?.data || []);
  const [loading, setLoading] = useState(() => !initialCachedPage);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageLoading, setPageLoading] = useState(false);
  const [hasMore, setHasMore] = useState(() => initialCachedPage?.hasMore ?? true);
  const booksRef = useRef(books);
  booksRef.current = books;
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const booksFetchesRef = useRef(new Map());
  const fetchSearchRef = useRef(null);
  const pageCacheReadyRef = useRef(null);
  const warmedCoverIdsRef = useRef(new Set());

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

  const getCachedPageEntry = useCallback((page) => {
    try {
      const raw = localStorage.getItem(`books_page_v3_${page}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.data) || parsed.data.length === 0 || !parsed.ts) {
        if (parsed) localStorage.removeItem(`books_page_v3_${page}`);
        return null;
      }
      if (Date.now() - parsed.ts > CACHE_TTL_MS) {
        localStorage.removeItem(`books_page_v3_${page}`);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }, []);

  const setCachedPage = useCallback((page, data, pageHasMore = data.length >= BOOKS_PER_PAGE) => {
    try {
      localStorage.setItem(`books_page_v3_${page}`, JSON.stringify({ ts: Date.now(), data, hasMore: pageHasMore, pageSize: BOOKS_PER_PAGE }));
      const pages = JSON.parse(localStorage.getItem('books_pages_v3_loaded') || '[]');
      if (!pages.includes(page)) {
        const next = [...pages, page].sort((first, second) => first - second);
        localStorage.setItem('books_pages_v3_loaded', JSON.stringify(next));
      }
    } catch {}
  }, []);

  const getSearchCachedPage = useCallback((term, page) => {
    try {
      const key = `search_cache_v2_${term.trim().toLowerCase()}_page_${page}`;
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      if (!cached?.ts || !Array.isArray(cached.data) || cached.data.length === 0 || Date.now() - cached.ts > CACHE_TTL_MS) {
        if (cached) localStorage.removeItem(key);
        return null;
      }
      return cached;
    } catch {
      return null;
    }
  }, []);

  const setSearchCachedPage = useCallback((term, page, data, pageHasMore) => {
    try {
      const key = `search_cache_v2_${term.trim().toLowerCase()}_page_${page}`;
      localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data, hasMore: pageHasMore }));
    } catch {}
  }, []);

  const ensurePageCacheVersion = useCallback(() => {
    if (!pageCacheReadyRef.current) {
      pageCacheReadyRef.current = (async () => {
        try {
          if (localStorage.getItem(PAGE_CACHE_SIZE_KEY) === PAGE_CACHE_VERSION) return;
        } catch {}

        await indexedDBCache.clearBooks();
        try {
          const keysToRemove = [];
          for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key?.startsWith('books_page_') || key === 'books_pages_loaded') keysToRemove.push(key);
          }
          keysToRemove.forEach(key => localStorage.removeItem(key));
          localStorage.setItem(PAGE_CACHE_SIZE_KEY, PAGE_CACHE_VERSION);
        } catch {}
      })();
    }
    return pageCacheReadyRef.current;
  }, []);

  const clearBookCaches = useCallback(async () => {
    try {
      booksCache.clear();
    } catch {}
    try {
      perfOptimizer.clearAll();
    } catch {}
    await indexedDBCache.clearBooks?.();
    try {
      const keysToRemove = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key) continue;
        if (key === 'books_pages_loaded' || key.startsWith('books_page_') || key.startsWith('search_cache_')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(key => localStorage.removeItem(key));
    } catch {}
  }, []);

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

  const mapRowToUi = useCallback((row) => {
    const created = row.created_at ? new Date(row.created_at) : null;
    const daysSinceCreation = created ? (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24) : Infinity;
    const isNew = Boolean(created) && !(daysSinceCreation > 14);
    const rating = row.rating !== null && row.rating !== undefined ? row.rating : 0;
    const filePath = row.file_url || '';
    const ext = filePath.split('.').pop()?.toLowerCase() || 'pdf';
    const coverImage = row.cover_image_url || null;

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
      cover_image_url: row.cover_image_url || null,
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
      .select('id, title, author, description, category_id, cover_image_url, file_url, downloads_count, pages, rating, created_at, year, language, isbn, publisher')
      .in('id', ids);
    if (error) return [];
    return (data || []).map(mapRowToUi);
  }, [mapRowToUi]);

  const fetchAll = useCallback(async (forceRefresh = false, page = 1, updatePage = true) => {
    const requestKey = `${forceRefresh ? 'refresh' : 'cached'}:${page}`;
    if (booksFetchesRef.current.has(requestKey)) return booksFetchesRef.current.get(requestKey);

    const request = (async () => {
      try {
        await ensurePageCacheVersion();
        const replacePage = pageBooks => {
          if (page === 1) {
            setBooks(pageBooks);
            return;
          }
          const start = (page - 1) * BOOKS_PER_PAGE;
          setBooks(current => {
            const next = [...current];
            next.splice(start, BOOKS_PER_PAGE, ...pageBooks);
            return next;
          });
        };

        let cachedPage = null;
        if (!forceRefresh) {
          const memoryCached = perfOptimizer.getMemoryCache(`books_page_v3_${page}`);
          if (memoryCached && Array.isArray(memoryCached.books) && memoryCached.books.length > 0) {
            cachedPage = { data: memoryCached.books, hasMore: memoryCached.hasMore ?? true };
          }
          if (!cachedPage) cachedPage = getCachedPageEntry(page);
          if (!cachedPage) {
            const idbBooks = await indexedDBCache.loadBooks(page);
            if (idbBooks && idbBooks.length > 0) {
              cachedPage = { data: idbBooks, hasMore: idbBooks.length >= BOOKS_PER_PAGE };
            }
          }

          if (cachedPage) {
            replacePage(cachedPage.data);
            setHasMore(cachedPage.hasMore ?? cachedPage.data.length >= BOOKS_PER_PAGE);
            setLoading(false);
          }
        }

        setLoading(page === 1 && booksRef.current.length === 0 && !cachedPage);
        const result = await withQueryTimeout(
          fetchBooksOptimized(supabase, page, BOOKS_PER_PAGE),
          20000,
          'Book list query timed out while loading the library.'
        );
        const { books: rows, hasMore: nextHasMore, error: fetchError } = result;
        if (fetchError) throw new Error(fetchError);

        const mapped = (rows || []).map(mapRowToUi);
        replacePage(mapped);
        setHasMore(nextHasMore);
        if (updatePage) setCurrentPage(page);
        perfOptimizer.setMemoryCache(`books_page_v3_${page}`, { books: mapped, hasMore: nextHasMore }, 5 * 60 * 1000);
        await indexedDBCache.saveBooks(page, mapped, 24);
        setCachedPage(page, mapped, nextHasMore);
      } catch {
        setNetworkRetryPage(page);
        setShowNetworkModal(false);
      } finally {
        setLoading(false);
      }
    })();

    booksFetchesRef.current.set(requestKey, request);
    try {
      return await request;
    } finally {
      booksFetchesRef.current.delete(requestKey);
    }
  }, [ensurePageCacheVersion, getCachedPageEntry, mapRowToUi, setCachedPage, setNetworkRetryPage, setShowNetworkModal, withQueryTimeout]);

  const fetchSearch = useCallback(async (term, page = 1) => {
    try {
      const cachedSearch = getSearchCachedPage(term, page);
      if (cachedSearch?.data) {
        setBooks(page === 1 ? cachedSearch.data : previous => [...previous, ...cachedSearch.data]);
        setHasMore(cachedSearch.hasMore ?? cachedSearch.data.length >= BOOKS_PER_PAGE);
        setCurrentPage(page);
        setLoading(false);
        setPageLoading(false);
        return;
      }

      setPageLoading(page !== 1);
      setLoading(page === 1);
      const from = (page - 1) * BOOKS_PER_PAGE;
      const to = from + BOOKS_PER_PAGE - 1;
      const query = term.trim();
      const fields = 'id, title, author, description, category_id, year, language, isbn, cover_image_url, file_url, created_at, downloads_count, pages, publisher, rating, rating_count';
      const categoryIds = categories
        .filter(category => (category.name || '').toLowerCase().includes(query.toLowerCase()))
        .map(category => category.id);
      const endRange = to + 1;

      const [textSearchResult, categorySearchResult] = await Promise.all([
        supabase
          .from('books')
          .select(fields)
          .or(`title.ilike.%${query}%,author.ilike.%${query}%,description.ilike.%${query}%,isbn.ilike.%${query}%`)
          .range(0, endRange),
        categoryIds.length
          ? supabase.from('books').select(fields).in('category_id', categoryIds).order('created_at', { ascending: false }).range(0, endRange)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (textSearchResult.error) throw textSearchResult.error;
      if (categorySearchResult.error) throw categorySearchResult.error;

      const allRows = [...(textSearchResult.data || []), ...(categorySearchResult.data || [])];
      const uniqueRows = Array.from(new Map(allRows.map(row => [row.id, row])).values())
        .sort((first, second) => new Date(second.created_at || 0) - new Date(first.created_at || 0));
      const rows = uniqueRows.slice(0, BOOKS_PER_PAGE);
      const mapped = rows.slice(0, BOOKS_PER_PAGE).map(mapRowToUi);

      if (page === 1) {
        setBooks(mapped);
      } else {
        setBooks(previous => [...previous, ...mapped]);
      }
      setHasMore(rows.length === BOOKS_PER_PAGE);
      setCurrentPage(page);
      setLoading(false);
      setPageLoading(false);
      setSearchCachedPage(term, page, mapped, rows.length === BOOKS_PER_PAGE);
    } catch {
      setNetworkRetryPage(page);
      setShowNetworkModal(false);
    }
  }, [categories, getSearchCachedPage, mapRowToUi, setNetworkRetryPage, setSearchCachedPage, setShowNetworkModal]);

  useEffect(() => {
    const toWarm = books.filter(book => {
      const id = String(book?.id || '');
      if (!id || warmedCoverIdsRef.current.has(id)) return false;
      warmedCoverIdsRef.current.add(id);
      return true;
    }).slice(0, 24);
    if (toWarm.length) void preloadBookCoverUrls(toWarm);
  }, [books]);

  return {
    books,
    setBooks,
    loading,
    setLoading,
    currentPage,
    setCurrentPage,
    currentPageRef,
    pageLoading,
    setPageLoading,
    hasMore,
    fetchAll,
    fetchSearch,
    fetchSearchRef,
    clearSearchCaches,
    clearBookCaches,
    mapRowToUi,
    fetchReadingBooksByIds,
  };
};

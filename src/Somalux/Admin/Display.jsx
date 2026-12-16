import React, { useEffect, useState } from 'react';
import { FiArrowDown, FiArrowUp, FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAdminUI } from './AdminUIContext';
import { BookCoverImage } from '../Books/BookCoverImage';
import { supabase } from '../Books/supabaseClient';
import './Display.css';

const PAGE_SIZE = 20;
const MAX_FEATURED_BOOKS = 30;
const MAX_POPULAR_BOOKS = 20;
const MAX_RECENT_BOOKS = 10;
const BOOK_FIELDS = 'id, title, author, cover_image_url, created_at, is_carousel_featured, is_popular, is_recent, popular_order';

const formatTimeSince = (dateValue) => {
  const timestamp = new Date(dateValue).getTime();
  if (!Number.isFinite(timestamp)) return '';

  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;

  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} week${weeks === 1 ? '' : 's'} ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;

  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? '' : 's'} ago`;
};

const Display = ({ mode = 'display' }) => {
  const isPopularMode = mode === 'popular';
  const isRecentMode = mode === 'recent';
  const selectionField = isPopularMode ? 'is_popular' : isRecentMode ? 'is_recent' : 'is_carousel_featured';
  const selectionLimit = isPopularMode ? MAX_POPULAR_BOOKS : isRecentMode ? MAX_RECENT_BOOKS : MAX_FEATURED_BOOKS;
  const sectionName = isPopularMode ? 'Popular' : isRecentMode ? 'Recent' : 'carousel';
  const pageTitle = isPopularMode ? 'Popular Books' : isRecentMode ? 'Recent Books' : 'Display Books';
  const selectionLabel = isPopularMode ? 'Popular books' : isRecentMode ? 'Recent books' : 'Carousel books';
  const [books, setBooks] = useState([]);
  const [featuredBooks, setFeaturedBooks] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalBooks, setTotalBooks] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [loadError, setLoadError] = useState('');
  const { showToast } = useAdminUI();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    let query = supabase
      .from('books')
      .select(BOOK_FIELDS, { count: 'exact' })
      .order('title', { ascending: true })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

    if (debouncedSearch) query = query.ilike('title', `%${debouncedSearch}%`);

    query.then(({ data, count, error }) => {
      if (!active) return;
      if (error) {
        setLoadError(error.message || 'Could not load books.');
        setBooks([]);
        return;
      }
      setBooks(data || []);
      setTotalBooks(count || 0);
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [debouncedSearch, page]);

  useEffect(() => {
    let active = true;
    let query = supabase
      .from('books')
      .select(BOOK_FIELDS)
      .eq(selectionField, true)
      .limit(selectionLimit);

    if (isPopularMode) {
      query = query
        .order('popular_order', { ascending: true, nullsFirst: false })
        .order('downloads_count', { ascending: false, nullsFirst: false })
        .order('rating', { ascending: false, nullsFirst: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    query.then(({ data, error }) => {
        if (!active) return;
        if (!error) setFeaturedBooks(data || []);
      })
      .catch(() => {});

    return () => { active = false; };
  }, [selectionField, selectionLimit, isPopularMode]);

  const toggleFeatured = async (book) => {
    const isFeatured = Boolean(book[selectionField]);
    if (!isFeatured && featuredBooks.length >= selectionLimit) {
      showToast({ type: 'error', message: `Choose up to ${selectionLimit} books for ${sectionName}.` });
      return;
    }

    setSavingId(book.id);
    try {
      const update = isPopularMode
        ? { [selectionField]: !isFeatured, popular_order: isFeatured ? null : featuredBooks.length + 1 }
        : { [selectionField]: !isFeatured };
      const { error } = await supabase
        .from('books')
        .update(update)
        .eq('id', book.id);
      if (error) throw error;

      if (isPopularMode && isFeatured) {
        const remaining = featuredBooks
          .filter(item => item.id !== book.id)
          .map((item, index) => ({ ...item, popular_order: index + 1 }));
        await Promise.all(remaining.map(item =>
          supabase
            .from('books')
            .update({ popular_order: item.popular_order })
            .eq('id', item.id)
        ).map(async request => {
          const { error: reorderError } = await request;
          if (reorderError) throw reorderError;
        }));
      }

      setBooks(current => current.map(item => (
        item.id === book.id
          ? { ...item, [selectionField]: !isFeatured, ...(isPopularMode ? { popular_order: update.popular_order } : {}) }
          : item
      )));
      setFeaturedBooks(current => {
        const next = isFeatured
          ? current.filter(item => item.id !== book.id)
          : [...current, { ...book, [selectionField]: true, ...(isPopularMode ? { popular_order: featuredBooks.length + 1 } : {}) }];

        if (isPopularMode) {
          return next
            .filter(item => item[selectionField])
            .map((item, index) => ({ ...item, popular_order: index + 1 }))
            .sort((first, second) => (first.popular_order || 0) - (second.popular_order || 0));
        }

        return next.sort((first, second) => (
          new Date(second.created_at).getTime() - new Date(first.created_at).getTime()
        ));
      });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || `Could not update ${sectionName} selection.` });
    } finally {
      setSavingId(null);
    }
  };

  const reorderFeatured = async (fromIndex, toIndex) => {
    if (!isPopularMode || fromIndex === toIndex || toIndex < 0 || toIndex >= featuredBooks.length) return;

    const previous = featuredBooks;
    const reordered = [...featuredBooks];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    const withOrder = reordered.map((book, index) => ({ ...book, popular_order: index + 1 }));

    setSavingId(moved.id);
    setFeaturedBooks(withOrder);
    try {
      await Promise.all(withOrder.map(book =>
        supabase
          .from('books')
          .update({ popular_order: book.popular_order })
          .eq('id', book.id)
      ).map(async request => {
        const { error } = await request;
        if (error) throw error;
      }));
      setBooks(current => current.map(item => {
        const ordered = withOrder.find(book => book.id === item.id);
        return ordered ? { ...item, popular_order: ordered.popular_order } : item;
      }));
    } catch (error) {
      setFeaturedBooks(previous);
      showToast({ type: 'error', message: error?.message || 'Could not update book order.' });
    } finally {
      setSavingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalBooks / PAGE_SIZE));

  return (
    <div className="display-page">
      <header className="display-page__header">
        <div>
          <h1>{pageTitle}</h1>
          <p>{isPopularMode ? 'Choose the books shown in the Popular section.' : isRecentMode ? 'Choose up to 10 books shown in the Recent section.' : 'Choose the books shown in the home carousel.'}</p>
        </div>
        <span className="display-page__count" aria-live="polite">
          {featuredBooks.length} / {selectionLimit} selected
        </span>
      </header>

      <section className="display-page__selected" aria-labelledby="display-selected-heading">
        <h2 id="display-selected-heading">{selectionLabel}</h2>
        {featuredBooks.length ? (
          <ul className="display-selected-list">
            {featuredBooks.map((book, index) => (
              <li className="display-selected-item" key={book.id}>
                <span className="display-selected-item__order">{index + 1}</span>
                <BookCoverImage
                  book={{ ...book, bookImage: book.cover_image_url }}
                  className="display-selected-item__cover"
                  loading={index === 0 ? 'eager' : 'lazy'}
                />
                <span className="display-selected-item__details">
                  <span className="display-selected-item__title">{book.title}</span>
                  <span className="display-selected-item__author">{book.author || 'Unknown author'}</span>
                </span>
                <button
                  type="button"
                  className="display-selected-item__remove"
                  aria-label={`Remove ${book.title} from ${pageTitle}`}
                  title={`Remove ${book.title}`}
                  disabled={savingId !== null}
                  onClick={() => toggleFeatured(book)}
                >
                  <FiX aria-hidden="true" />
                </button>
                {isPopularMode && (
                  <div className="display-selected-item__reorder">
                    <button
                      type="button"
                      className="display-selected-item__reorder-up"
                      aria-label={`Move ${book.title} up`}
                      title={`Move ${book.title} up`}
                      disabled={index === 0 || savingId !== null}
                      onClick={() => reorderFeatured(index, index - 1)}
                    >
                      <FiArrowUp aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="display-selected-item__reorder-down"
                      aria-label={`Move ${book.title} down`}
                      title={`Move ${book.title} down`}
                      disabled={index === featuredBooks.length - 1 || savingId !== null}
                      onClick={() => reorderFeatured(index, index + 1)}
                    >
                      <FiArrowDown aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="display-page__empty">No books selected. Select books below to show them in {isPopularMode ? 'the Popular section' : isRecentMode ? 'the Recent section' : 'the carousel'}.</p>
        )}
      </section>

      <section className="display-page__library" aria-labelledby="display-library-heading">
        <div className="display-page__library-header">
          <h2 id="display-library-heading">Book library</h2>
          <label className="display-search">
            <FiSearch aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search titles"
              aria-label="Search book titles"
            />
          </label>
        </div>

        {loadError ? (
          <p className="display-page__error">
            Could not load books. Confirm the book selection migration has been applied. {loadError}
          </p>
        ) : loading ? (
          <div className="display-page__loading" role="status" aria-label="Loading books">
            <span className="display-page__spinner" aria-hidden="true" />
          </div>
        ) : books.length ? (
          <div className="display-book-list">
            {books.map(book => {
              const isFeatured = Boolean(book[selectionField]);
              const disabled = savingId !== null || (!isFeatured && featuredBooks.length >= selectionLimit);
              return (
                <div className="display-book-row" key={book.id}>
                  <BookCoverImage
                    book={{ ...book, bookImage: book.cover_image_url }}
                    className="display-book-row__cover"
                  />
                  <span className="display-book-row__details">
                    <span className="display-book-row__title">{book.title}</span>
                    <span className="display-book-row__author">{book.author || 'Unknown author'}</span>
                    {book.created_at && (
                      <time
                        className="display-book-row__age"
                        dateTime={book.created_at}
                        title={new Date(book.created_at).toLocaleString()}
                      >
                        Added {formatTimeSince(book.created_at)}
                      </time>
                    )}
                  </span>
                  <button
                    type="button"
                    className={`display-book-row__toggle${isFeatured ? ' is-selected' : ''}`}
                    disabled={disabled}
                    onClick={() => toggleFeatured(book)}
                    aria-label={`${isFeatured ? 'Remove' : 'Add'} ${book.title} ${isFeatured ? 'from' : 'to'} ${pageTitle}`}
                  >
                    {isFeatured ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
                    <span>{isFeatured ? 'Added' : 'Add'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="display-page__empty">No books match this title.</p>
        )}

        <nav className="display-pagination" aria-label="Book library pages">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} aria-label="Previous page">
            <FiChevronLeft aria-hidden="true" />
          </button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage(current => current + 1)} aria-label="Next page">
            <FiChevronRight aria-hidden="true" />
          </button>
        </nav>
      </section>
    </div>
  );
};

export default Display;
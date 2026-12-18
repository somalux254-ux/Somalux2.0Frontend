import React, { useEffect, useState } from 'react';
import { FiArrowDown, FiArrowUp, FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAdminUI } from '../Context/AdminUIContext';
import { BookCoverImage } from '../../Books/BookCoverImage';
import { supabase } from '../../Books/supabaseClient';
import './Popular.css';

const PAGE_SIZE = 20;
const MAX_POPULAR_BOOKS = 20;
const ALPHABET_LETTERS = ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const BOOK_FIELDS = 'id, title, author, cover_image_url, created_at, is_popular, popular_order';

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

const Popular = () => {
  const { showToast } = useAdminUI();
  const [books, setBooks] = useState([]);
  const [popularBooks, setPopularBooks] = useState([]);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeLetter, setActiveLetter] = useState('All');
  const [page, setPage] = useState(1);
  const [totalBooks, setTotalBooks] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [loadError, setLoadError] = useState('');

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
    if (activeLetter !== 'All') query = query.ilike('title', `${activeLetter}%`);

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
  }, [activeLetter, debouncedSearch, page]);

  useEffect(() => {
    let active = true;
    supabase
      .from('books')
      .select(BOOK_FIELDS)
      .eq('is_popular', true)
      .order('popular_order', { ascending: true, nullsFirst: false })
      .order('downloads_count', { ascending: false, nullsFirst: false })
      .order('rating', { ascending: false, nullsFirst: false })
      .limit(MAX_POPULAR_BOOKS)
      .then(({ data, error }) => {
        if (!active || error) return;
        setPopularBooks(data || []);
      });
    return () => { active = false; };
  }, []);

  const togglePopular = async (book) => {
    const isPopular = Boolean(book.is_popular);
    if (!isPopular && popularBooks.length >= MAX_POPULAR_BOOKS) {
      showToast({ type: 'error', message: 'Choose up to 20 books for Popular.' });
      return;
    }

    setSavingId(book.id);
    try {
      const update = {
        is_popular: !isPopular,
        popular_order: isPopular ? null : popularBooks.length + 1,
      };
      const { error } = await supabase.from('books').update(update).eq('id', book.id);
      if (error) throw error;

      if (isPopular) {
        const remaining = popularBooks
          .filter(item => item.id !== book.id)
          .map((item, index) => ({ ...item, popular_order: index + 1 }));
        await Promise.all(remaining.map(item =>
          supabase.from('books').update({ popular_order: item.popular_order }).eq('id', item.id)
        ).map(async request => {
          const { error: reorderError } = await request;
          if (reorderError) throw reorderError;
        }));
        setPopularBooks(remaining);
      } else {
        setPopularBooks(current => [...current, { ...book, is_popular: true, popular_order: current.length + 1 }]
          .sort((first, second) => (first.popular_order || 0) - (second.popular_order || 0)));
      }

      setBooks(current => current.map(item =>
        item.id === book.id ? { ...item, is_popular: !isPopular, popular_order: update.popular_order } : item
      ));
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not update Popular selection.' });
    } finally {
      setSavingId(null);
    }
  };

  const reorderPopular = async (fromIndex, toIndex) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= popularBooks.length) return;
    const previous = popularBooks;
    const reordered = [...popularBooks];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    const withOrder = reordered.map((item, index) => ({ ...item, popular_order: index + 1 }));

    setSavingId(moved.id);
    setPopularBooks(withOrder);
    try {
      await Promise.all(withOrder.map(item =>
        supabase.from('books').update({ popular_order: item.popular_order }).eq('id', item.id)
      ).map(async request => {
        const { error } = await request;
        if (error) throw error;
      }));
      setBooks(current => current.map(item => {
        const ordered = withOrder.find(book => book.id === item.id);
        return ordered ? { ...item, popular_order: ordered.popular_order } : item;
      }));
    } catch (error) {
      setPopularBooks(previous);
      showToast({ type: 'error', message: error?.message || 'Could not update Popular book order.' });
    } finally {
      setSavingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalBooks / PAGE_SIZE));

  return (
    <div className="popular-admin-page">
      <header className="popular-admin-page__header">
        <div className="popular-admin-page__header-copy">
          <h1>Popular Books</h1>
          <p>Choose the books shown in the Popular section.</p>
        </div>
        <span className="popular-admin-page__count" aria-live="polite">
          {popularBooks.length} / {MAX_POPULAR_BOOKS} selected
        </span>
      </header>

      <section className="popular-admin-page__selected" aria-labelledby="popular-selected-heading">
        <h2 id="popular-selected-heading" className="popular-admin-page__selected-heading">Popular books</h2>
        {popularBooks.length ? (
          <ul className="popular-admin-page__selected-list">
            {popularBooks.map((book, index) => (
              <li className="popular-admin-page__selected-item" key={book.id}>
                <span className="popular-admin-page__selected-order">{index + 1}</span>
                <BookCoverImage book={{ ...book, bookImage: book.cover_image_url }} className="popular-admin-page__selected-cover" />
                <span className="popular-admin-page__selected-details">
                  <span className="popular-admin-page__selected-title">{book.title}</span>
                  <span className="popular-admin-page__selected-author">{book.author || 'Unknown author'}</span>
                </span>
                <div className="popular-admin-page__reorder">
                  <button type="button" aria-label={`Move ${book.title} up`} disabled={index === 0 || savingId !== null} onClick={() => reorderPopular(index, index - 1)}>
                    <FiArrowUp aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Move ${book.title} down`} disabled={index === popularBooks.length - 1 || savingId !== null} onClick={() => reorderPopular(index, index + 1)}>
                    <FiArrowDown aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  className="popular-admin-page__selected-remove"
                  aria-label={`Remove ${book.title} from Popular Books`}
                  disabled={savingId !== null}
                  onClick={() => togglePopular(book)}
                >
                  <FiX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="popular-admin-page__empty">No books selected. Select books below to show them in the Popular section.</p>
        )}
      </section>

      <section className="popular-admin-page__library" aria-labelledby="popular-library-heading">
        <nav className="admin-alphabet-row" aria-label="Filter popular books alphabetically">
          {ALPHABET_LETTERS.map(letter => (
            <button
              key={letter}
              type="button"
              className={`admin-letter-button${activeLetter === letter ? ' active' : ''}`}
              aria-pressed={activeLetter === letter}
              onClick={() => {
                setActiveLetter(letter);
                setPage(1);
              }}
            >
              {letter}
            </button>
          ))}
        </nav>
        <div className="popular-admin-page__library-header">
          <h2 id="popular-library-heading">Library</h2>
          <label className="popular-admin-page__search">
            <FiSearch aria-hidden="true" />
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search titles" aria-label="Search book titles" />
          </label>
        </div>

        {loadError ? (
          <p className="popular-admin-page__error">Could not load books. {loadError}</p>
        ) : loading ? (
          <div className="popular-admin-page__loading" role="status" aria-label="Loading books"><span className="popular-admin-page__spinner" aria-hidden="true" /></div>
        ) : books.length ? (
          <div className="popular-admin-page__book-list">
            {books.map(book => {
              const isPopular = Boolean(book.is_popular);
              const disabled = savingId !== null || (!isPopular && popularBooks.length >= MAX_POPULAR_BOOKS);
              return (
                <div className={`popular-admin-page__book-row${isPopular ? ' is-selected' : ''}`} key={book.id}>
                  <BookCoverImage book={{ ...book, bookImage: book.cover_image_url }} className="popular-admin-page__book-cover" />
                  <span className="popular-admin-page__book-details">
                    <span className="popular-admin-page__book-title">{book.title}</span>
                    <span className="popular-admin-page__book-author">{book.author || 'Unknown author'}</span>
                    {book.created_at && <time className="popular-admin-page__book-age" dateTime={book.created_at}>Added {formatTimeSince(book.created_at)}</time>}
                  </span>
                  <button
                    type="button"
                    className={`popular-admin-page__book-toggle${isPopular ? ' is-selected' : ''}`}
                    disabled={disabled}
                    onClick={() => togglePopular(book)}
                    aria-label={`${isPopular ? 'Remove' : 'Add'} ${book.title} ${isPopular ? 'from' : 'to'} Popular Books`}
                  >
                    {isPopular ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
                    <span>{isPopular ? 'Added' : 'Add'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="popular-admin-page__empty">No books match this title.</p>
        )}

        <nav className="popular-admin-page__pagination" aria-label="Popular library pages">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} aria-label="Previous page"><FiChevronLeft aria-hidden="true" /></button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage(current => current + 1)} aria-label="Next page"><FiChevronRight aria-hidden="true" /></button>
        </nav>
      </section>
    </div>
  );
};

export default Popular;

import React, { useEffect, useState } from 'react';
import { FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAdminUI } from '../Context/AdminUIContext';
import { BookCoverImage } from '../../Books/BookCoverImage';
import { supabase } from '../../Books/supabaseClient';
import './Recents.css';

const PAGE_SIZE = 20;
const MAX_RECENT_BOOKS = 10;
const ALPHABET_LETTERS = ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const BOOK_FIELDS = 'id, title, author, cover_image_url, created_at, is_recent';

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

const Recents = () => {
  const { showToast } = useAdminUI();
  const [books, setBooks] = useState([]);
  const [recentBooks, setRecentBooks] = useState([]);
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
      .eq('is_recent', true)
      .order('created_at', { ascending: false })
      .limit(MAX_RECENT_BOOKS)
      .then(({ data, error }) => {
        if (!active || error) return;
        setRecentBooks(data || []);
      });
    return () => { active = false; };
  }, []);

  const toggleRecent = async (book) => {
    const isRecent = Boolean(book.is_recent);
    if (!isRecent && recentBooks.length >= MAX_RECENT_BOOKS) {
      showToast({ type: 'error', message: 'Choose up to 10 books for Recent.' });
      return;
    }

    setSavingId(book.id);
    try {
      const { error } = await supabase
        .from('books')
        .update({ is_recent: !isRecent })
        .eq('id', book.id);
      if (error) throw error;

      setBooks(current => current.map(item =>
        item.id === book.id ? { ...item, is_recent: !isRecent } : item
      ));

      setRecentBooks(current => {
        const next = isRecent
          ? current.filter(item => item.id !== book.id)
          : [...current, { ...book, is_recent: true }];
        return next.sort((first, second) =>
          new Date(second.created_at).getTime() - new Date(first.created_at).getTime()
        );
      });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not update Recent selection.' });
    } finally {
      setSavingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalBooks / PAGE_SIZE));

  return (
    <div className="recents-admin-page">
      <header className="recents-admin-page__header">
        <div className="recents-admin-page__header-copy">
          <h1>Recent Books</h1>
          <p>Choose up to 10 books shown in the Recent section.</p>
        </div>
        <span className="recents-admin-page__count" aria-live="polite">
          {recentBooks.length} / {MAX_RECENT_BOOKS} selected
        </span>
      </header>

      <section className="recents-admin-page__selected" aria-labelledby="recents-selected-heading">
        <h2 id="recents-selected-heading" className="recents-admin-page__selected-heading">Recent books</h2>
        {recentBooks.length ? (
          <ul className="recents-admin-page__selected-list">
            {recentBooks.map((book, index) => (
              <li className="recents-admin-page__selected-item" key={book.id}>
                <span className="recents-admin-page__selected-order">{index + 1}</span>
                <BookCoverImage book={{ ...book, bookImage: book.cover_image_url }} className="recents-admin-page__selected-cover" />
                <span className="recents-admin-page__selected-details">
                  <span className="recents-admin-page__selected-title">{book.title}</span>
                  <span className="recents-admin-page__selected-author">{book.author || 'Unknown author'}</span>
                </span>
                <button
                  type="button"
                  className="recents-admin-page__selected-remove"
                  aria-label={`Remove ${book.title} from Recent Books`}
                  disabled={savingId !== null}
                  onClick={() => toggleRecent(book)}
                >
                  <FiX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="recents-admin-page__empty">No books selected. Select books below to show them in the Recent section.</p>
        )}
      </section>

      <section className="recents-admin-page__library" aria-labelledby="recents-library-heading">
        <nav className="admin-alphabet-row" aria-label="Filter recent books alphabetically">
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
        <div className="recents-admin-page__library-header">
          <h2 id="recents-library-heading">Library</h2>
          <label className="recents-admin-page__search">
            <FiSearch aria-hidden="true" />
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search titles" aria-label="Search book titles" />
          </label>
        </div>

        {loadError ? (
          <p className="recents-admin-page__error">Could not load books. {loadError}</p>
        ) : loading ? (
          <div className="recents-admin-page__loading" role="status" aria-label="Loading books"><span className="recents-admin-page__spinner" aria-hidden="true" /></div>
        ) : books.length ? (
          <div className="recents-admin-page__book-list">
            {books.map(book => {
              const isRecent = Boolean(book.is_recent);
              const disabled = savingId !== null || (!isRecent && recentBooks.length >= MAX_RECENT_BOOKS);
              return (
                <div className={`recents-admin-page__book-row${isRecent ? ' is-selected' : ''}`} key={book.id}>
                  <BookCoverImage book={{ ...book, bookImage: book.cover_image_url }} className="recents-admin-page__book-cover" />
                  <span className="recents-admin-page__book-details">
                    <span className="recents-admin-page__book-title">{book.title}</span>
                    <span className="recents-admin-page__book-author">{book.author || 'Unknown author'}</span>
                    {book.created_at && <time className="recents-admin-page__book-age" dateTime={book.created_at}>Added {formatTimeSince(book.created_at)}</time>}
                  </span>
                  <button
                    type="button"
                    className={`recents-admin-page__book-toggle${isRecent ? ' is-selected' : ''}`}
                    disabled={disabled}
                    onClick={() => toggleRecent(book)}
                    aria-label={`${isRecent ? 'Remove' : 'Add'} ${book.title} ${isRecent ? 'from' : 'to'} Recent Books`}
                  >
                    {isRecent ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
                    <span>{isRecent ? 'Added' : 'Add'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="recents-admin-page__empty">No books match this title.</p>
        )}

        <nav className="recents-admin-page__pagination" aria-label="Recent library pages">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} aria-label="Previous page"><FiChevronLeft aria-hidden="true" /></button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage(current => current + 1)} aria-label="Next page"><FiChevronRight aria-hidden="true" /></button>
        </nav>
      </section>
    </div>
  );
};

export default Recents;

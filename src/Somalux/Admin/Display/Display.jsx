import React, { useEffect, useState } from 'react';
import { FiCheck, FiChevronLeft, FiChevronRight, FiPlus, FiSearch, FiX } from 'react-icons/fi';
import { useAdminUI } from '../Context/AdminUIContext';
import { BookCoverImage } from '../../Books/BookCoverImage';
import { supabase } from '../../Books/supabaseClient';
import './Display.css';

const PAGE_SIZE = 20;
const MAX_FEATURED_BOOKS = 30;
const ALPHABET_LETTERS = ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const BOOK_FIELDS = 'id, title, author, cover_image_url, created_at, is_carousel_featured';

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

const Display = () => {
  const { showToast } = useAdminUI();
  const [books, setBooks] = useState([]);
  const [featuredBooks, setFeaturedBooks] = useState([]);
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
      .eq('is_carousel_featured', true)
      .order('created_at', { ascending: false })
      .limit(MAX_FEATURED_BOOKS)
      .then(({ data, error }) => {
        if (!active || error) return;
        setFeaturedBooks(data || []);
      });
    return () => { active = false; };
  }, []);

  const toggleFeatured = async (book) => {
    const isFeatured = Boolean(book.is_carousel_featured);
    if (!isFeatured && featuredBooks.length >= MAX_FEATURED_BOOKS) {
      showToast({ type: 'error', message: 'Choose up to 30 books for the carousel.' });
      return;
    }
    setSavingId(book.id);
    try {
      const { error } = await supabase
        .from('books')
        .update({ is_carousel_featured: !isFeatured })
        .eq('id', book.id);
      if (error) throw error;

      setBooks(current => current.map(item =>
        item.id === book.id ? { ...item, is_carousel_featured: !isFeatured } : item
      ));
      setFeaturedBooks(current => {
        const next = isFeatured
          ? current.filter(item => item.id !== book.id)
          : [...current, { ...book, is_carousel_featured: true }];
        return next.sort((first, second) =>
          new Date(second.created_at).getTime() - new Date(first.created_at).getTime()
        );
      });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not update carousel selection.' });
    } finally {
      setSavingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalBooks / PAGE_SIZE));

  return (
    <div className="carousel-admin-page">
      <header className="carousel-admin-page__header">
        <div className="carousel-admin-page__header-copy">
          <h1>Display Books</h1>
          <p>Choose the books shown in the home carousel.</p>
        </div>
        <span className="carousel-admin-page__count" aria-live="polite">
          {featuredBooks.length} / {MAX_FEATURED_BOOKS} selected
        </span>
      </header>

      <section className="carousel-admin-page__selected" aria-labelledby="carousel-selected-heading">
        <h2 id="carousel-selected-heading" className="carousel-admin-page__selected-heading">Carousel books</h2>
        {featuredBooks.length ? (
          <ul className="carousel-admin-page__selected-list">
            {featuredBooks.map((book, index) => (
              <li className="carousel-admin-page__selected-item" key={book.id}>
                <span className="carousel-admin-page__selected-order">{index + 1}</span>
                <BookCoverImage book={{ ...book, bookImage: book.cover_image_url }} className="carousel-admin-page__selected-cover" />
                <span className="carousel-admin-page__selected-details">
                  <span className="carousel-admin-page__selected-title">{book.title}</span>
                  <span className="carousel-admin-page__selected-author">{book.author || 'Unknown author'}</span>
                </span>
                <button type="button" className="carousel-admin-page__selected-remove" aria-label={`Remove ${book.title} from the carousel`} disabled={savingId !== null} onClick={() => toggleFeatured(book)}>
                  <FiX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="carousel-admin-page__empty">No books selected. Select books below to show them in the carousel.</p>
        )}
      </section>

      <section className="carousel-admin-page__library" aria-labelledby="carousel-library-heading">
        <nav className="admin-alphabet-row" aria-label="Filter display books alphabetically">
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
        <div className="carousel-admin-page__library-header">
          <h2 id="carousel-library-heading">Library</h2>
          <label className="carousel-admin-page__search">
            <FiSearch aria-hidden="true" />
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search titles" aria-label="Search book titles" />
          </label>
        </div>

        {loadError ? (
          <p className="carousel-admin-page__error">Could not load books. {loadError}</p>
        ) : loading ? (
          <div className="carousel-admin-page__loading" role="status" aria-label="Loading books"><span className="carousel-admin-page__spinner" aria-hidden="true" /></div>
        ) : books.length ? (
          <div className="carousel-admin-page__book-list">
            {books.map(book => {
              const isFeatured = Boolean(book.is_carousel_featured);
              const disabled = savingId !== null || (!isFeatured && featuredBooks.length >= MAX_FEATURED_BOOKS);
              return (
                <div className={`carousel-admin-page__book-row${isFeatured ? ' is-selected' : ''}`} key={book.id}>
                  <BookCoverImage book={{ ...book, bookImage: book.cover_image_url }} className="carousel-admin-page__book-cover" />
                  <span className="carousel-admin-page__book-details">
                    <span className="carousel-admin-page__book-title">{book.title}</span>
                    <span className="carousel-admin-page__book-author">{book.author || 'Unknown author'}</span>
                    {book.created_at && <time className="carousel-admin-page__book-age" dateTime={book.created_at}>Added {formatTimeSince(book.created_at)}</time>}
                  </span>
                  <button type="button" className={`carousel-admin-page__book-toggle${isFeatured ? ' is-selected' : ''}`} disabled={disabled} onClick={() => toggleFeatured(book)} aria-label={`${isFeatured ? 'Remove' : 'Add'} ${book.title} ${isFeatured ? 'from' : 'to'} carousel`}>
                    {isFeatured ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
                    <span>{isFeatured ? 'Added' : 'Add'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="carousel-admin-page__empty">No books match this title.</p>
        )}

        <nav className="carousel-admin-page__pagination" aria-label="Carousel library pages">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} aria-label="Previous page"><FiChevronLeft aria-hidden="true" /></button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage(current => current + 1)} aria-label="Next page"><FiChevronRight aria-hidden="true" /></button>
        </nav>
      </section>
    </div>
  );
};

export default Display;

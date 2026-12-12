import React, { useEffect, useState } from 'react';
import { getBookCoverUrl } from '../Admin/api';
import { makeTitledCoverFallback } from './bookPanelUtils';

export const BookCoverImage = ({
  book,
  className = 'book-coverBKP',
  loading = 'lazy',
  decoding = 'async',
  style,
}) => {
  const [source, setSource] = useState(() =>
    book?.bookImage || makeTitledCoverFallback(book?.title, book?.author)
  );

  useEffect(() => {
    let active = true;
    const fallback = makeTitledCoverFallback(book?.title, book?.author);

    if (book?.bookImage) {
      setSource(book.bookImage);
      return () => { active = false; };
    }

    setSource(fallback);
    if (!book?.id) return () => { active = false; };

    getBookCoverUrl(book.id)
      .then(url => { if (active) setSource(url); })
      .catch(() => { if (active) setSource(fallback); });

    return () => { active = false; };
  }, [book?.id, book?.bookImage, book?.title, book?.author]);

  const handleImageError = () => {
    if (book?.bookImage && source === book.bookImage && book?.id) {
      getBookCoverUrl(book.id)
        .then(setSource)
        .catch(() => setSource(makeTitledCoverFallback(book.title, book.author)));
      return;
    }
    setSource(makeTitledCoverFallback(book?.title, book?.author));
  };

  return (
    <img
      src={source}
      alt={book?.title || 'Book cover'}
      className={className}
      loading={loading}
      decoding={decoding}
      style={style}
      onError={handleImageError}
    />
  );
};

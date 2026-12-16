export const CURRENTLY_READING_EVENT = 'somalux:currently-reading-updated';
export const CURRENTLY_READING_LIMIT = 5;

const getStorageKey = (userId) => `somalux_currently_reading_v1_${userId}`;
const getBooksStorageKey = (userId) => `${getStorageKey(userId)}_books`;

export const getCurrentlyReadingBooks = (userId) => {
  if (!userId || typeof window === 'undefined') return [];

  try {
    const storedBooks = JSON.parse(window.localStorage.getItem(getBooksStorageKey(userId)) || '[]');
    return Array.isArray(storedBooks)
      ? storedBooks.filter(book => book?.id != null).slice(0, CURRENTLY_READING_LIMIT)
      : [];
  } catch {
    return [];
  }
};

export const getCurrentlyReadingIds = (userId) => {
  if (!userId || typeof window === 'undefined') return [];

  try {
    const storedIds = JSON.parse(window.localStorage.getItem(getStorageKey(userId)) || '[]');
    const uniqueIds = Array.isArray(storedIds)
      ? [...new Set(storedIds.filter(id => typeof id === 'string' || typeof id === 'number').map(String))].slice(0, CURRENTLY_READING_LIMIT)
      : [];

    if (JSON.stringify(storedIds) !== JSON.stringify(uniqueIds)) {
      window.localStorage.setItem(getStorageKey(userId), JSON.stringify(uniqueIds));
    }

    return uniqueIds;
  } catch {
    return [];
  }
};

export const recordCurrentlyReading = (userId, book) => {
  if (!userId || book?.id == null || typeof window === 'undefined') return;

  const bookId = String(book.id);
  const nextIds = [bookId, ...getCurrentlyReadingIds(userId).filter(id => id !== bookId)].slice(0, CURRENTLY_READING_LIMIT);

  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(nextIds));
    const nextBooks = [book, ...getCurrentlyReadingBooks(userId).filter(item => String(item.id) !== bookId)]
      .slice(0, CURRENTLY_READING_LIMIT);
    window.localStorage.setItem(getBooksStorageKey(userId), JSON.stringify(nextBooks));
    window.dispatchEvent(new CustomEvent(CURRENTLY_READING_EVENT, {
      detail: { userId: String(userId), book },
    }));
  } catch {}
};

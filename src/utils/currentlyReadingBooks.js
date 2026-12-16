export const CURRENTLY_READING_EVENT = 'somalux:currently-reading-updated';
export const CURRENTLY_READING_LIMIT = 5;

const getStorageKey = (userId) => `somalux_currently_reading_v1_${userId}`;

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
    window.dispatchEvent(new CustomEvent(CURRENTLY_READING_EVENT, {
      detail: { userId: String(userId), book },
    }));
  } catch {}
};

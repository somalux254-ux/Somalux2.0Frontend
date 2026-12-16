import React from 'react';

const CAROUSEL_INTERVAL_MS = 60000;
const carouselClockOrigin = Date.now();

export const scheduleCarouselAutoAdvance = (callback, phaseMs) => {
  const elapsed = (Date.now() - carouselClockOrigin) % CAROUSEL_INTERVAL_MS;
  const phase = phaseMs % CAROUSEL_INTERVAL_MS;
  const initialDelay = (phase - elapsed + CAROUSEL_INTERVAL_MS) % CAROUSEL_INTERVAL_MS;
  let intervalId = null;

  const timeoutId = window.setTimeout(() => {
    callback();
    intervalId = window.setInterval(callback, CAROUSEL_INTERVAL_MS);
  }, initialDelay);

  return () => {
    window.clearTimeout(timeoutId);
    if (intervalId !== null) window.clearInterval(intervalId);
  };
};

export const duplicateBooksForCarousel = (books) => [
  ...books,
  ...books.map(book => ({ ...book, __isCarouselClone: true })),
];

export const advanceCarouselTrack = (track, itemCount, direction = 1) => {
  if (!track || itemCount < 2) return;

  const firstCard = track.firstElementChild;
  const loopStart = track.children[itemCount];
  const cardWidth = firstCard?.getBoundingClientRect().width || 150;
  const gap = parseFloat(window.getComputedStyle(track).gap) || 10;
  const loopWidth = loopStart
    ? loopStart.getBoundingClientRect().left - track.getBoundingClientRect().left + track.scrollLeft
    : 0;
  const maxScroll = track.scrollWidth - track.clientWidth;

  if (maxScroll <= 0 || loopWidth <= 0) return;

  let startLeft = track.scrollLeft >= loopWidth
    ? track.scrollLeft - loopWidth
    : track.scrollLeft;
  if (direction < 0 && startLeft < 1) startLeft = loopWidth;
  if (startLeft !== track.scrollLeft) track.scrollLeft = startLeft;

  const targetLeft = startLeft + direction * (cardWidth + gap);
  const startedAt = performance.now();
  const duration = 2200;
  const originalScrollSnap = track.style.scrollSnapType;
  const originalScrollBehavior = track.style.scrollBehavior;
  track.style.scrollSnapType = 'none';
  track.style.scrollBehavior = 'auto';

  const animateScroll = (now) => {
    const progress = Math.min((now - startedAt) / duration, 1);
    const easedProgress = 0.5 - Math.cos(progress * Math.PI) / 2;
    track.scrollLeft = startLeft + (targetLeft - startLeft) * easedProgress;

    if (progress < 1) {
      window.requestAnimationFrame(animateScroll);
      return;
    }

    if (track.scrollLeft >= loopWidth) track.scrollLeft -= loopWidth;
    else if (track.scrollLeft <= 0) track.scrollLeft += loopWidth;
    track.style.scrollSnapType = originalScrollSnap;
    track.style.scrollBehavior = originalScrollBehavior;
  };

  window.requestAnimationFrame(animateScroll);
};

export const highlightSearchText = (text, searchText) => {
  const value = String(text || '');
  const query = String(searchText || '').trim();
  if (!query) return value;

  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = value.split(new RegExp(`(${escapedQuery})`, 'ig'));
  return parts.map((part, index) =>
    part.toLowerCase() === query.toLowerCase()
      ? <mark key={`${part}-${index}`} className="search-matchBKP">{part}</mark>
      : part
  );
};

export const makeTitledCoverFallback = (title, author) => {
  const safeTitle = String(title || 'SomaLux Book').replace(/[&<>"']/g, '');
  const safeAuthor = String(author || 'SomaLux Library').replace(/[&<>"']/g, '');
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 840'%3E%3Crect width='600' height='840' fill='%231d5a45'/%3E%3Crect x='28' y='28' width='544' height='784' fill='none' stroke='%23ffffff' stroke-opacity='.22' stroke-width='3'/%3E%3Ctext x='300' y='350' text-anchor='middle' fill='%23e9fff7' font-family='Arial' font-size='46' font-weight='700'%3E${encodeURIComponent(safeTitle).slice(0, 120)}%3C/text%3E%3Ctext x='300' y='650' text-anchor='middle' fill='%23b9dacf' font-family='Arial' font-size='24'%3E${encodeURIComponent(safeAuthor).slice(0, 100)}%3C/text%3E%3C/svg%3E`;
};

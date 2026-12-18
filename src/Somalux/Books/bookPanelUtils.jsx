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

export const makeTitledCoverFallback = (_title, _author) => {
  return makeBookCoverLoadingFallback();

  // Legacy fallback content intentionally unreachable. All missing covers use one neutral placeholder.
};

export const makeBookCoverLoadingFallback = () => (
  `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 840'%3E%3Cdefs%3E%3ClinearGradient id='skeleton' x1='0' y1='0' x2='1' y2='0'%3E%3Cstop stop-color='%23202a35'/%3E%3Cstop offset='.5' stop-color='%23343f4b'/%3E%3Cstop offset='1' stop-color='%23202a35'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='600' height='840' rx='18' fill='%23151d26'/%3E%3Crect x='82' y='255' width='436' height='24' rx='12' fill='url(%23skeleton)'/%3E%3Crect x='132' y='305' width='336' height='18' rx='9' fill='%23ffffff' fill-opacity='.07'/%3E%3C/svg%3E`
);

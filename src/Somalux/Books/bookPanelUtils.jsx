import React from 'react';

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

import React from 'react';

export default function PageHeader({ selectedBooksCount, maxPicks }) {
  return (
    <header className="sector-picks__page-header">
      <div>
        <h1>Sectors</h1>
        <p>Choose sectors, then pick up to 20 books for each.</p>
      </div>
      <span className="sector-picks__count" aria-live="polite">
        {selectedBooksCount} / {maxPicks} books
      </span>
    </header>
  );
}

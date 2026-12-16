import React from 'react';
import { AnimatedBooksShelf } from './AnimatedBooksShelf';

export const RecentBooksShelf = ({ activeSector, books, renderBookCard }) => (
  <AnimatedBooksShelf
    mode="recent"
    title="Recent"
    books={books}
    activeSector={activeSector}
    renderBookCard={renderBookCard}
    emptyText="No recent books available."
  />
);
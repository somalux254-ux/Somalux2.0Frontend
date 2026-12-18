import React from 'react';
import { AnimatedBooksShelf } from './AnimatedBooksShelf';

export const PopularBooksShelf = ({ activeSector, books, onBooksChange, onOpen, showAllSectorPage, renderBookCard }) => (
  <AnimatedBooksShelf
    mode="popular"
    title="Popular"
    books={books}
    activeSector={activeSector}
    onOpen={onOpen}
    showAllSectorPage={showAllSectorPage}
    renderBookCard={renderBookCard}
    onBooksChange={onBooksChange}
    emptyText="No popular books selected yet."
  />
);
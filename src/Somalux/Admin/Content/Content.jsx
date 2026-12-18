import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import Books from '../Books/Books';
import BookCovers from './BookCovers';
import UniversitiesManagement from '../Universities/UniversitiesManagement';
import PastPapersManagement from '../PastPapers/PastPapersManagement';
import './Content.css';

const Content = ({ userProfile }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('books');

  const selectTab = (tab) => {
    setActiveTab(tab);
    const nextParams = new URLSearchParams(searchParams);
    if (tab === 'books') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', tab);
    }
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'pastpapers') {
      setActiveTab('pastpapers');
    } else if (tabParam === 'universities') {
      setActiveTab('universities');
    } else if (tabParam === 'covers') {
      setActiveTab('covers');
    } else {
      setActiveTab('books');
    }
  }, [searchParams]);

  return (
    <div className="content-page">
      <header className="content-page-header">
        <h1>Content</h1>
        <div className="content-tabs content-page-tabs">
          <button
            className={`content-tab ${activeTab === 'books' ? 'active' : ''}`}
            onClick={() => selectTab('books')}
          >
            Books
          </button>
          <button
            className={`content-tab ${activeTab === 'universities' ? 'active' : ''}`}
            onClick={() => selectTab('universities')}
          >
            Universities
          </button>
          <button
            className={`content-tab ${activeTab === 'covers' ? 'active' : ''}`}
            onClick={() => selectTab('covers')}
          >
            Book Covers
          </button>
          <button
            className={`content-tab ${activeTab === 'pastpapers' ? 'active' : ''}`}
            onClick={() => selectTab('pastpapers')}
          >
            Past Papers
          </button>
        </div>
      </header>

      {activeTab === 'books' && <Books userProfile={userProfile} />}
      {activeTab === 'covers' && <BookCovers />}
      {activeTab === 'universities' && <UniversitiesManagement userProfile={userProfile} />}
      {activeTab === 'pastpapers' && <PastPapersManagement userProfile={userProfile} />}
    </div>
  );
};

export default Content;

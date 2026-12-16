import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import Books from './Books';
import UniversitiesManagement from './Universities/UniversitiesManagement';
import PastPapersManagement from './PastPapers/PastPapersManagement';
import './ContentManagement.css';

const ContentManagement = ({ userProfile }) => {
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('books');

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'pastpapers') {
      setActiveTab('pastpapers');
    } else if (tabParam === 'universities') {
      setActiveTab('universities');
    } else {
      setActiveTab('books');
    }
  }, [searchParams]);

  return (
    <div className="content-page">
      <div className="content-tabs content-page-tabs">
        <button 
          className={`content-tab ${activeTab === 'books' ? 'active' : ''}`}
          onClick={() => setActiveTab('books')}
        >
          Books
        </button>
        <button 
          className={`content-tab ${activeTab === 'universities' ? 'active' : ''}`}
          onClick={() => setActiveTab('universities')}
        >
          Universities
        </button>
        <button 
          className={`content-tab ${activeTab === 'pastpapers' ? 'active' : ''}`}
          onClick={() => setActiveTab('pastpapers')}
        >
          Past Papers
        </button>
      </div>

      {activeTab === 'books' && <Books userProfile={userProfile} />}
      {activeTab === 'universities' && <UniversitiesManagement userProfile={userProfile} />}
      {activeTab === 'pastpapers' && <PastPapersManagement userProfile={userProfile} />}
    </div>
  );
};

export default ContentManagement;
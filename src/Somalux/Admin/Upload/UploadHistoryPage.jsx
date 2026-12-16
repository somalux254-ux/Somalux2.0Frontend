import React, { useState } from 'react';
import { FiTrash2 } from 'react-icons/fi';
import { UploadHistory } from './UploadHistory';
import { clearAllUploadHistory } from '../../PastPapers/pastPapersApi';

const UploadHistoryPage = ({ userProfile }) => {
  const [isClearing, setIsClearing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleClearAllHistory = async () => {
    if (window.confirm('Are you sure you want to delete ALL upload history? This action cannot be undone.')) {
      try {
        setIsClearing(true);
        await clearAllUploadHistory();
        // Force a complete refresh
        setRefreshKey(prev => prev + 1);
        alert('Upload history cleared successfully!');
      } catch (err) {
        alert('Failed to clear upload history. Please try again.');
      } finally {
        setIsClearing(false);
      }
    }
  };

  return (
    <div className="upload-history-page">
      <div className="upload-history-page__header">
        <h2 className="upload-history-page__title">
          Upload History
        </h2>
        <button
          onClick={handleClearAllHistory}
          disabled={isClearing}
          className="upload-history-clear-button"
        >
          <FiTrash2 size={16} />
          {isClearing ? 'Clearing...' : 'Clear All History'}
        </button>
      </div>
      
      <UploadHistory 
        reloadTrigger={refreshKey}
        userProfile={userProfile} 
        onClose={() => {}} 
      />
    </div>
  );
};

export default UploadHistoryPage;

import React from 'react';
import { FiDownload, FiX } from 'react-icons/fi';

const SimpleScrollBookmarksPage = ({
  isOpen,
  bookmarkPages,
  currentPage,
  notes,
  onClose,
  onJumpToPage,
  onOpenSummary,
  onToggleBookmark,
  onDownloadBookmarks,
}) => {
  if (!isOpen) return null;

  return (
    <div className="ssr-bookmarks-page-overlay">
      <div className="ssr-bookmarks-page">
        <div className="ssr-bookmarks-page-header">
          <div className="ssr-bookmarks-page-header-content">
            <h2>⭐ My Bookmarks</h2>
            <span className="ssr-bookmarks-page-count">
              {bookmarkPages.length} marked page{bookmarkPages.length !== 1 ? 's' : ''}
            </span>
          </div>
          <button onClick={onClose} className="ssr-bookmarks-page-close" title="Close bookmarks">
            <FiX size={20} />
          </button>
        </div>

        <div className="ssr-bookmarks-page-content">
          {bookmarkPages.length > 0 ? (
            <div className="ssr-bookmarks-page-list">
              {bookmarkPages.map((page, index) => {
                const note = notes.get(page);
                const noteText = note?.text || note;

                return (
                  <div
                    key={`bookmark-page-${page}`}
                    className={`ssr-bookmarks-page-item ${currentPage === page ? 'active' : ''} ${note ? 'has-note' : ''}`}
                    style={{ animationDelay: `${index * 0.05}s` }}
                  >
                    <div
                      className="ssr-bookmarks-page-item-left"
                      onClick={() => onJumpToPage(page)}
                    >
                      <div className="ssr-bookmarks-page-item-number-box">
                        <span className="ssr-bookmarks-page-item-number">{page}</span>
                        {note && <span className="ssr-bookmarks-page-item-note-tick">✓</span>}
                      </div>
                      <div className="ssr-bookmarks-page-item-details">
                        <div className="ssr-bookmarks-page-item-title">Page {page}</div>
                        {note && (
                          <div className="ssr-bookmarks-page-item-note-preview">
                            <span className="ssr-bookmarks-page-item-note-icon">📝</span>
                            {noteText.substring(0, 50)}
                          </div>
                        )}
                      </div>
                      {currentPage === page && (
                        <span className="ssr-bookmarks-page-item-reading">Reading</span>
                      )}
                    </div>
                    <div className="ssr-bookmarks-page-item-actions">
                      <button
                        className="ssr-bookmarks-page-action-btn ssr-bookmarks-page-summary-btn"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenSummary(page);
                        }}
                        title="View summary"
                      >
                        📋
                      </button>
                      <button
                        className="ssr-bookmarks-page-action-btn ssr-bookmarks-page-remove-btn"
                        onClick={(event) => {
                          event.stopPropagation();
                          onToggleBookmark(page);
                        }}
                        title="Remove bookmark"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="ssr-bookmarks-page-empty">
              <div className="ssr-bookmarks-page-empty-icon">⭐</div>
              <p>No bookmarks yet</p>
              <small>Mark pages while reading to keep track</small>
            </div>
          )}
        </div>

        {bookmarkPages.length > 0 && (
          <div className="ssr-bookmarks-page-footer">
            <button
              onClick={onDownloadBookmarks}
              className="ssr-bookmarks-page-download-btn"
              title="Download bookmarked pages"
            >
              <FiDownload size={16} /> Download All ({bookmarkPages.length})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SimpleScrollBookmarksPage;
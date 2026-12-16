import React from 'react';
import { FiDownload } from 'react-icons/fi';

const SimpleScrollNavigation = ({
  isOpen,
  numPages,
  currentPage,
  bookmarkPages,
  onJumpToPage,
  onOpenSummary,
  onToggleBookmark,
  onDownloadBookmarks,
}) => {
  if (!isOpen) return null;

  return (
    <div className="ssr-toc-sidebar">
      <div className="ssr-toc-header">
        <h3>Pages</h3>
      </div>
      {bookmarkPages.length > 0 && (
        <div className="ssr-bookmarks-section ssr-bookmarks-mobile">
          <div className="ssr-bookmarks-title">
            <span>⭐ Bookmarks</span>
            <button
              onClick={onDownloadBookmarks}
              className="ssr-bookmark-export-btn"
              title="Download bookmarked pages"
            >
              <FiDownload size={14} />
            </button>
          </div>
          <div className="ssr-bookmarks-list">
            {bookmarkPages.map((page) => (
              <div
                key={`bookmark-${page}`}
                className={`ssr-bookmark-item ${currentPage === page ? 'active' : ''}`}
                onClick={() => onJumpToPage(page)}
              >
                <span className="ssr-bookmark-page">⭐ {page}</span>
                <div className="ssr-bookmark-spacer" />
                <div className="ssr-bookmark-actions">
                  <button
                    className="ssr-bookmark-summary"
                    onClick={(event) => {
                      event.stopPropagation();
                      onOpenSummary(page);
                    }}
                    title="View summary"
                  >
                    📋
                  </button>
                  <button
                    className="ssr-bookmark-remove"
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
            ))}
          </div>
        </div>
      )}
      <div className="ssr-toc-list">
        {numPages && Array.from({ length: numPages }, (_, index) => index + 1).map((page) => (
          <div
            key={page}
            className={`ssr-toc-item ${currentPage === page ? 'active' : ''}`}
            onClick={() => onJumpToPage(page)}
          >
            <span className="ssr-toc-page">{page}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SimpleScrollNavigation;
import React from 'react';
import { FiBookmark, FiList, FiX } from 'react-icons/fi';

const SimpleScrollReaderHeader = ({
  title,
  author,
  currentPage,
  bookmarks,
  onToggleBookmark,
  zoomIndicatorRef,
  zoomPercent,
  onToggleTOC,
  isAudioPlaying,
  isPaused,
  onToggleAudio,
  numPages,
  onClose,
}) => (
  <div className="ssr-header">
    <div className="ssr-title-section">
      <div className="ssr-title-line">
        <button
          onClick={() => onToggleBookmark(currentPage)}
          className={`ssr-icon-btn ssr-bookmark-btn-desktop ${bookmarks.has(currentPage) ? 'active' : ''}`}
          title={bookmarks.has(currentPage) ? 'Remove bookmark' : 'Add bookmark'}
        >
          ⭐
        </button>
        <button
          onClick={() => onToggleBookmark(currentPage)}
          className={`ssr-icon-btn ssr-bookmark-btn-mobile ${bookmarks.has(currentPage) ? 'active' : ''}`}
          title={bookmarks.has(currentPage) ? 'Remove bookmark' : 'Add bookmark'}
        >
          <FiBookmark size={18} fill={bookmarks.has(currentPage) ? 'currentColor' : 'none'} />
        </button>
        <h2 className="ssr-title">{title}</h2>
        <div ref={zoomIndicatorRef} className="ssr-zoom-indicator" aria-live="polite" title="Current zoom">
          {zoomPercent}%
        </div>
      </div>
      {author && <p className="ssr-author">{author}</p>}
    </div>

    <div className="ssr-top-controls">
      <div className="ssr-mobile-controls-wrapper">
        <button onClick={onToggleTOC} className="ssr-icon-btn ssr-toc-toggle" title="Toggle table of contents">
          <FiList size={18} />
        </button>
      </div>
      <div className="ssr-audio-controls-group">
        {(!isAudioPlaying || isPaused) && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onToggleAudio(); }}
            className="ssr-icon-btn"
            title={isPaused ? 'Resume audio' : 'Play audio'}
            aria-label={isPaused ? 'Resume audio' : 'Play audio'}
          >
            ▶️
          </button>
        )}
        {isAudioPlaying && !isPaused && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onToggleAudio(); }}
            className="ssr-icon-btn active"
            title="Pause audio"
            aria-label="Pause audio"
          >
            ⏸️
          </button>
        )}
      </div>
      {numPages && (
        <div className="ssr-page-indicator">
          <span className="ssr-page-num">{currentPage}</span>
          <span className="ssr-page-sep">/</span>
          <span className="ssr-page-total">{numPages}</span>
        </div>
      )}
      <button onClick={onClose} className="ssr-close-corner-btn" title="Close (Esc)">
        <FiX size={18} />
      </button>
    </div>
  </div>
);

export default SimpleScrollReaderHeader;
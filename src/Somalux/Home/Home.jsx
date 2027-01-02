import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FiX, FiFileText } from 'react-icons/fi';
import bookFooterIcon from '../../Assets/book-footer.svg';
import './Home.css';

const BookPanel = React.lazy(() => import('../Books/BookPanel').then(({ BookPanel: component }) => ({ default: component })));
const PaperPanel = React.lazy(() => import('../PastPapers/Pastpapers').then(({ PaperPanel: component }) => ({ default: component })));
const Profile = React.lazy(() => import('../UserProfile/Profile').then(({ Profile: component }) => ({ default: component })));

const useBookManagementInteractions = ({ activeTab, isBooksOrExamsPage }) => {
  const [isHeaderHidden, setIsHeaderHidden] = useState(false);
  const tabContentRef = useRef(null);
  const previousActiveTabRef = useRef(activeTab);

  useEffect(() => {
    const previousActiveTab = previousActiveTabRef.current;
    previousActiveTabRef.current = activeTab;

    if (previousActiveTab === activeTab || !isBooksOrExamsPage) return;

    if (document.scrollingElement) {
      document.scrollingElement.scrollTop = 0;
    }
    const root = document.getElementById('root');
    if (root) root.scrollTop = 0;
  }, [activeTab, isBooksOrExamsPage]);

  useEffect(() => {
    if (!isBooksOrExamsPage || activeTab !== 'books') {
      setIsHeaderHidden(false);
      return;
    }

    const scrollContainer = document.getElementById('root');
    if (!scrollContainer) return;

    let previousScrollTop = scrollContainer.scrollTop;
    const handleScroll = () => {
      const currentScrollTop = scrollContainer.scrollTop;
      const scrollDelta = currentScrollTop - previousScrollTop;

      if (currentScrollTop <= 24) {
        setIsHeaderHidden(false);
      } else if (Math.abs(scrollDelta) > 6) {
        setIsHeaderHidden(scrollDelta > 0);
      }

      previousScrollTop = currentScrollTop;
    };

    scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    return () => scrollContainer.removeEventListener('scroll', handleScroll);
  }, [activeTab, isBooksOrExamsPage]);

  useEffect(() => {
    document.body.classList.add('book-page-no-scrollbar');
    document.documentElement.style.scrollbarWidth = 'none';
    document.body.style.scrollbarWidth = 'none';
    document.documentElement.style.msOverflowStyle = 'none';
    document.body.style.msOverflowStyle = 'none';

    return () => {
      document.documentElement.classList.remove('book-page-no-scrollbar');
      document.body.classList.remove('book-page-no-scrollbar');
      document.documentElement.style.removeProperty('scrollbar-width');
      document.body.style.removeProperty('scrollbar-width');
      document.documentElement.style.removeProperty('-ms-overflow-style');
      document.body.style.removeProperty('-ms-overflow-style');
    };
  }, []);

  return { isHeaderHidden, tabContentRef };
};

export const BookManagement = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [headerSearchTerm, setHeaderSearchTerm] = useState('');
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [isAllSectorPageOpen, setIsAllSectorPageOpen] = useState(false);

  // Determine active tab from URL path
  const getActiveTabFromPath = () => {
    const path = location.pathname;
    // Extract the tab segment after /BookManagement/
    const match = path.match(/\/BookManagement\/([a-z]+)/);
    if (match) {
      const tabName = match[1];
      if (['pastpapers', 'chatme'].includes(tabName)) {
        return tabName;
      }
    }
    return 'books'; // default
  };

  const activeTab = getActiveTabFromPath();
  const isBooksOrExamsPage = /^\/BookManagement(?:\/pastpapers)?\/?$/i.test(location.pathname);
  const { isHeaderHidden, tabContentRef } = useBookManagementInteractions({ activeTab, isBooksOrExamsPage });

  useLayoutEffect(() => {
    window.NativeSplash?.hide();
  }, []);

  // Detect active text input and viewport shrink so the bottom tabs hide while the mobile keyboard is open.
  useEffect(() => {
    const viewport = window.visualViewport;

    const updateKeyboardState = () => {
      const activeElement = document.activeElement;
      const isTextInput = activeElement?.matches('input, textarea, [contenteditable="true"]');
      const viewportHeight = viewport?.height || window.innerHeight;
      const keyboardSpace = Math.max(0, window.innerHeight - viewportHeight);
      setIsKeyboardOpen(Boolean(isTextInput && keyboardSpace > 120));
    };

    const clearKeyboardState = () => {
      window.requestAnimationFrame(() => setIsKeyboardOpen(false));
    };

    window.addEventListener('resize', updateKeyboardState);
    viewport?.addEventListener('resize', updateKeyboardState);
    document.addEventListener('focusin', updateKeyboardState);
    document.addEventListener('focusout', clearKeyboardState);

    updateKeyboardState();
    return () => {
      window.removeEventListener('resize', updateKeyboardState);
      viewport?.removeEventListener('resize', updateKeyboardState);
      document.removeEventListener('focusin', updateKeyboardState);
      document.removeEventListener('focusout', clearKeyboardState);
    };
  }, []);

  // Render only the active tab component to avoid rendering all at once
  const renderActiveComponent = () => {
    try {
      switch (activeTab) {
        case 'pastpapers':
          return (
            <React.Suspense fallback={null}>
              <PaperPanel headerSearchTerm={headerSearchTerm} onHeaderSearchChange={setHeaderSearchTerm} />
            </React.Suspense>
          );
        case 'books':
        default:
          return (
            <React.Suspense fallback={null}>
              <BookPanel
                headerSearchTerm={headerSearchTerm}
                onHeaderSearchChange={setHeaderSearchTerm}
                onFullPageChange={setIsAllSectorPageOpen}
              />
            </React.Suspense>
          );
      }
    } catch (error) {
      return (
        <div style={{ padding: '20px', color: '#ff6b6b', border: '1px solid #ff6b6b' }}>
          <h3>Error loading {activeTab} tab</h3>
          <p>{error.message}</p>
          <details style={{ whiteSpace: 'pre-wrap', marginTop: '10px' }}>
            <summary>Stack trace:</summary>
            {error.stack}
          </details>
        </div>
      );
    }
  };

  // Tab definitions (without components to avoid rendering all)
  const tabs = [
    { id: 'books',      label: 'Books',     Icon: () => <img className="tab-icon custom-tab-icon" src={bookFooterIcon} alt="" aria-hidden="true" /> },
    { id: 'pastpapers', label: 'Exams',     Icon: FiFileText },
  ];

  // Navigate to tab by updating URL
  const navigateToTab = (tabId) => {
    const basePath = '/BookManagement';
    const tabPath = tabId === 'books' ? '' : `/${tabId}`;
    navigate(`${basePath}${tabPath}`, { replace: false });
  };

  // Check if chat is selected to hide header and tabs
  return (
    <div className={`book-management ${isHeaderHidden ? 'header-hidden' : ''} ${isKeyboardOpen ? 'keyboard-open' : ''} ${isAllSectorPageOpen ? 'all-sector-page-open' : ''} ${location.state?.reopenAuth ? 'auth-returning' : ''}`}>
      {/* Header */}
      <div className="book-management-header">
          <div className="book-management-header-actions">
            <button
              type="button"
              className="book-management-system-button"
              aria-label="Somalux app"
              title="Somalux app"
              onClick={() => navigate('/')}
            >
              <img src="/Som144.png" alt="" aria-hidden="true" />
            </button>
            <div className="book-management-search is-open">
                <input
                  type="text"
                  className="header-search-input"
                  placeholder={activeTab === 'pastpapers' ? 'Search papers...' : 'Search books...'}
                  aria-label={activeTab === 'pastpapers' ? 'Search papers' : 'Search books'}
                  value={headerSearchTerm}
                  onChange={(event) => setHeaderSearchTerm(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setHeaderSearchTerm('');
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                />
                {headerSearchTerm && (
                  <button
                    type="button"
                    className="header-search-close"
                    aria-label="Clear search"
                    title="Clear search"
                    onClick={() => setHeaderSearchTerm('')}
                  >
                    <FiX size={17} aria-hidden="true" />
                  </button>
                )}
                <span className="header-search-end-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round">
                    <circle cx="9.5" cy="9.5" r="6.2" />
                    <line x1="14" y1="14" x2="21.5" y2="21.5" />
                  </svg>
                </span>
              </div>
            {/* Reusable Profile component */}
            <div className="book-management-profile-actions">
              <React.Suspense fallback={null}><Profile /></React.Suspense>
            </div>
          </div>
      </div>

      {/* Tab Bar */}
      <div className="tools-scroll-container-convert">
        <div className="tool-group-convert">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              data-tab-id={tab.id}
              className={`tool-button-convert ${activeTab === tab.id ? 'active-convert' : ''}`}
              onClick={() => navigateToTab(tab.id)}
            >
              <tab.Icon className="tab-icon" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div
        className="file-converter-content-convert"
        data-active-tab={activeTab}
        ref={tabContentRef}
      >
        {renderActiveComponent()}
      </div>
    </div>
  );
};
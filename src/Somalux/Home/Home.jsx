import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BookPanel } from "../Books/BookPanel";
import { PaperPanel } from "../PastPapers/Pastpapers";
import { Profile } from '../UserProfile/Profile';
import VerificationBadge from "../Admin/VerificationBadge";
import { supabase } from '../Books/supabaseClient';
import './Home.css';

const useBookManagementInteractions = ({ activeTab, isBooksOrExamsPage, navigate }) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const tabSwipeStartRef = useRef(null);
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
    const content = tabContentRef.current;
    if (!content || !isBooksOrExamsPage) return undefined;

    const handlePointerDown = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) {
        tabSwipeStartRef.current = null;
        return;
      }
      if (event.target.closest('input, textarea, select, button, a, [data-disable-tab-swipe]')) {
        tabSwipeStartRef.current = null;
        return;
      }

      tabSwipeStartRef.current = {
        x: event.clientX,
        y: event.clientY,
        activeTab,
        pointerId: event.pointerId,
      };

      try {
        content.setPointerCapture(event.pointerId);
      } catch (_) {
        // Pointer capture may not be available in every embedded browser.
      }
    };

    const handlePointerUp = (event) => {
      const start = tabSwipeStartRef.current;
      tabSwipeStartRef.current = null;
      if (!start || start.pointerId !== event.pointerId) return;

      const deltaX = event.clientX - start.x;
      const deltaY = event.clientY - start.y;
      if (Math.abs(deltaX) < 50 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

      if (deltaX < 0) {
        navigate(start.activeTab === 'books' ? '/BookManagement/pastpapers' : '/BookManagement', { replace: false });
      } else {
        navigate(start.activeTab === 'pastpapers' ? '/BookManagement' : '/BookManagement/pastpapers', { replace: false });
      }
    };

    const handlePointerCancel = () => {
      tabSwipeStartRef.current = null;
    };

    content.addEventListener('pointerdown', handlePointerDown, { passive: true });
    content.addEventListener('pointerup', handlePointerUp, { passive: true });
    content.addEventListener('pointercancel', handlePointerCancel, { passive: true });

    return () => {
      content.removeEventListener('pointerdown', handlePointerDown);
      content.removeEventListener('pointerup', handlePointerUp);
      content.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [activeTab, isBooksOrExamsPage, navigate]);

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

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 10);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return { isScrolled, tabContentRef };
};

const useCurrentUserTier = () => {
  const [currentUserTier, setCurrentUserTier] = useState('basic');

  useEffect(() => {
    let isMounted = true;

    const fetchUserTier = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!isMounted) return;

        if (!user) {
          setCurrentUserTier('basic');
          return;
        }

        const { data: profile, error } = await supabase
          .from('profiles')
          .select('subscription_tier')
          .eq('id', user.id)
          .single();

        if (!isMounted) return;
        if (error) {
          setCurrentUserTier('basic');
          return;
        }
        setCurrentUserTier(profile?.subscription_tier || 'basic');
      } catch (error) {
        if (isMounted) setCurrentUserTier('basic');
      }
    };

    fetchUserTier();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      if (session?.user) {
        fetchUserTier();
      } else {
        setCurrentUserTier('basic');
      }
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe?.();
    };
  }, []);

  return currentUserTier;
};

export const BookManagement = () => {
  const navigate = useNavigate();
  const location = useLocation();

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
  const { isScrolled, tabContentRef } = useBookManagementInteractions({ activeTab, isBooksOrExamsPage, navigate });
  const currentUserTier = useCurrentUserTier();

  // Render only the active tab component to avoid rendering all at once
  const renderActiveComponent = () => {
    try {
      switch (activeTab) {
        case 'pastpapers':
          return (
            <React.Suspense fallback={<div style={{ padding: '20px', color: '#888' }}>Loading Past Papers...</div>}>
              <PaperPanel />
            </React.Suspense>
          );
        case 'books':
        default:
          return (
            <React.Suspense fallback={<div style={{ padding: '20px', color: '#888' }}>Loading Books...</div>}>
              <BookPanel />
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
    { id: 'books',      label: 'Books' },
    { id: 'pastpapers', label: 'Exams' },
  ];

  // Navigate to tab by updating URL
  const navigateToTab = (tabId) => {
    const basePath = '/BookManagement';
    const tabPath = tabId === 'books' ? '' : `/${tabId}`;
    navigate(`${basePath}${tabPath}`, { replace: false });
  };

  // Check if chat is selected to hide header and tabs
  return (
    <div className={`book-management ${isScrolled ? 'scrolled' : ''} ${location.state?.reopenAuth ? 'auth-returning' : ''}`}>
      {/* Header */}
      <div className="book-management-header">
          <div className="book-management-brand">
            <h2 className="header-title">Somalux</h2>
            <div className="book-management-premium-badge">
              <VerificationBadge tier={currentUserTier} size="sm" showLabel={false} showTooltip={true} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Reusable Profile component */}
            <Profile />
          </div>
      </div>

      {/* Tab Bar */}
      <div className="tools-scroll-container-convert">
        <div className="tool-group-convert">
          {tabs.map(tab => (
            <button
              key={tab.id}
              data-tab-id={tab.id}
              className={`tool-button-convert ${activeTab === tab.id ? 'active-convert' : ''}`}
              onClick={() => navigateToTab(tab.id)}
            >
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
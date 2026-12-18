import React, { useEffect, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate, useLocation, Link } from 'react-router-dom';
import { 
  FiBarChart2, FiBookOpen, FiUpload, FiFolder,
  FiSettings, FiUsers, FiChevronLeft, FiChevronRight,
  FiRefreshCw, FiCheck, FiClock, FiDownload, FiHardDrive,
  FiEye, FiTrendingUp, FiLayers, FiMail, FiImage
} from 'react-icons/fi';
import { MdApps } from 'react-icons/md';

import { getCurrentUserProfile } from './api';
import { API_URL } from '../../config';
import './admin.css';
import { AdminUIProvider } from './Context/AdminUIContext';
import { supabase } from '../Books/supabaseClient';
import { pushBackAction, popBackAction } from '../Services/backNavigation';
import UploadHistoryPage from './Upload/UploadHistoryPage';
import profilePlaceholder from '../../Assets/user-profile.svg';

// NotificationBadge stays — now used for submissions and other alerts
const NotificationBadge = ({ count }) => {
  if (!count || count === 0) return null;
  return <span className="notification-badge">{count > 99 ? '99+' : count}</span>;
};

// Books-only admin pages
const Overview = React.lazy(() => import('./Overview/Overview'));
const Content = React.lazy(() => import('./Content/Content'));
const Display = React.lazy(() => import('./Display/Display'));
const Popular = React.lazy(() => import('./Popular/Popular'));
const Recents = React.lazy(() => import('./Recents/Recents'));
const Sectors = React.lazy(() => import('./Sectors/SectorsPage'));
const BookCategories = React.lazy(() => import('./Category/Category'));
const Upload = React.lazy(() => import('./Upload/Upload'));
const AutoUpload = React.lazy(() => import('./Upload/AutoUpload'));
const PastPapersAutoDownload = React.lazy(() => import('../Downloads/PastPapersAutoDownload'));
const Submissions = React.lazy(() => import('./Submissions/Submissions'));
const Settings = React.lazy(() => import('./Settings/Settings'));
const Users = React.lazy(() => import('./Users/Users'));
const Verify = React.lazy(() => import('./Verify/Verify'));
const UserDetails = React.lazy(() => import('./Users/UserDetails'));
const UserSearchDetails = React.lazy(() => import('./Users/UserSearchDetails'));
const SendEmails = React.lazy(() => import('./Email/SendEmails'));
const GitHubFolderImport = React.lazy(() => import('./GitHub/GitHubFolderImport'));

function preloadAdminRoute(pathname) {
  if (pathname === '/books/admin' || pathname === '/books/admin/') return import('./Overview/Overview');
  if (pathname.startsWith('/books/admin/content')) return import('./Content/Content');
  if (pathname.startsWith('/books/admin/display')) return import('./Display/Display');
  if (pathname.startsWith('/books/admin/popular')) return import('./Popular/Popular');
  if (pathname.startsWith('/books/admin/recent')) return import('./Recents/Recents');
  if (pathname.startsWith('/books/admin/sector-picks')) return import('./Sectors/SectorsPage');
  if (pathname.startsWith('/books/admin/categories')) return import('./Category/Category');
  if (pathname === '/books/admin/upload') return import('./Upload/Upload');
  if (pathname.startsWith('/books/admin/auto-upload')) return import('./Upload/AutoUpload');
  if (pathname.startsWith('/books/admin/auto-download')) return import('../Downloads/PastPapersAutoDownload');
  if (pathname.startsWith('/books/admin/submissions')) return import('./Submissions/Submissions');
  if (pathname.startsWith('/books/admin/send-emails')) return import('./Email/SendEmails');
  if (pathname.includes('/search')) return import('./Users/UserSearchDetails');
  if (/\/books\/admin\/users\/[^/]+/.test(pathname)) return import('./Users/UserDetails');
  if (pathname.startsWith('/books/admin/users')) return import('./Users/Users');
  if (pathname.startsWith('/books/admin/verify')) return import('./Verify/Verify');
  if (pathname.startsWith('/books/admin/settings')) return import('./Settings/Settings');
  if (pathname.startsWith('/books/admin/github-import')) return import('./GitHub/GitHubFolderImport');
  return null;
}

export const BooksAdmin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [pendingSubmissions, setPendingSubmissions] = useState(0);
  const [userProfile, setUserProfile] = useState(null);
  const [authUserEmail, setAuthUserEmail] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  // Start downloading the active page while the profile/access check runs.
  useEffect(() => {
    preloadAdminRoute(location.pathname)?.catch((error) => {
    });
  }, [location.pathname]);

  // Load admin profile and auth user email
  useEffect(() => {
    (async () => {
      try {
        // The persisted session is available locally; the profiles query below
        // still verifies access without waiting on an extra auth endpoint call.
        const { data: { session } = {} } = await supabase.auth.getSession();
        const user = session?.user || null;
        setAuthUserEmail(user?.email);

        const profile = await getCurrentUserProfile(user);
        setUserProfile(profile);
      } catch  {
      } finally {
        setLoadingProfile(false);
      }
    })();
  }, []);

  // Fetch submissions summary for notification badges
  useEffect(() => {
    const fetchSummary = async () => {
      try {
        const { data: { session: currentSession }, error: sessionError } = await supabase.auth.getSession();
        let accessToken = currentSession?.access_token;
        if (!sessionError && accessToken) {
          const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
          if (userError || !userData?.user) {
            const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
            if (!refreshError) accessToken = refreshed?.session?.access_token;
          }
        }
        if (!accessToken) {
          const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
          if (!refreshError) accessToken = refreshed?.session?.access_token;
        }
        const res = await fetch(`${API_URL}/api/elib/submissions/summary`, {
          headers: {
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            ...(userProfile?.email ? { 'x-actor-email': userProfile.email } : {}),
            ...(userProfile?.id ? { 'x-actor-id': userProfile.id } : {}),
          },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Failed to load submissions summary');
        setPendingSubmissions(json.totalPending || 0);
      } catch  {
      }
    };
    fetchSummary();
  }, [userProfile]);

  // Collapse sidebar on mobile
  useEffect(() => {
    const handleResize = () => {
      setCollapsed(window.innerWidth <= 860);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleNativeBack = () => navigate('/BookManagement');
    pushBackAction(handleNativeBack);
    return () => popBackAction(handleNativeBack);
  }, [navigate]);

  const ADMIN_EMAILS = ['campuslives254@gmail.com', 'paltechsomalux@gmail.com', 'somalux254@gmail.com', 'eliblearning@gmail.com'];
  const userEmail = userProfile?.email || authUserEmail;
  const isAdmin = ['admin', 'super_admin'].includes(userProfile?.role) || ADMIN_EMAILS.includes(userEmail);
  const isEditor = userProfile?.role === 'editor' || isAdmin;
  const isSuperAdmin = ADMIN_EMAILS.includes(userEmail);
  const hasAdminAccess = isAdmin || isEditor;
  const canAccessContentFeatures = isEditor || isAdmin;
  const isBookCoversPage = location.pathname === '/books/admin/content'
    && new URLSearchParams(location.search).get('tab') === 'covers';

  // Build breadcrumb segments from current location
  const buildBreadcrumbs = () => {
    const basePath = '/books/admin';
    const path = location.pathname.startsWith(basePath)
      ? location.pathname.slice(basePath.length)
      : location.pathname;

    const segments = path.split('/').filter(Boolean);
    const crumbs = [];

    const pushCrumb = (label, to) => {
      crumbs.push({ label, to });
    };

    // Always start with Home
    pushCrumb('Home', basePath);

    if (segments.length === 0) return crumbs;

    const labels = {
      content: 'Content',
      display: 'Display',
      upload: 'Upload',
      'auto-upload': 'Auto Upload',
      users: 'Users',
      settings: 'Settings',
      'github-import': 'GitHub',
    };

    let currentPath = basePath;
    segments.forEach((seg, index) => {
      currentPath += `/${seg}`;
      let label = labels[seg];

      if (!label) {
        if (segments[index - 1] === 'users') {
          label = 'Details';
        } else {
          label = seg.charAt(0).toUpperCase() + seg.slice(1);
        }
      }

      pushCrumb(label, index === segments.length - 1 ? null : currentPath);
    });

    return crumbs;
  };

  const breadcrumbs = buildBreadcrumbs();

  if (loadingProfile) {
    return (
      <div style={{
        display: 'flex', justifyContent: 'center', alignItems: 'center',
        height: '100vh', background: '#0b141a', color: '#8696a0'
      }}>
        Loading...
      </div>
    );
  }

  // If not signed in or not an authorized admin/editor, reopen authentication
  // rather than silently leaving the user on the admin route.
  if (!hasAdminAccess) {
    navigate('/BookManagement', {
      replace: true,
      state: { reopenAuth: true, authAction: 'access the admin area' }
    });
    return null;
  }

  return (
    <AdminUIProvider>
      <div className="admin-root">
        
        {/* SIDEBAR */}
        <aside className={`admin-sidebar ${collapsed ? 'collapsed' : ''}`}>
          <div className="admin-brand" onClick={() => navigate('/books/admin')}>
            <span className="brand-dot" />
            <span className="brand-text">Admin</span>
          </div>

          {/* −−− NAVIGATION −−− */}
          <nav className="admin-nav">

            {/* MAIN DASHBOARD */}
            {isAdmin && (
              <NavLink to="/books/admin" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <FiBarChart2 /> <span className="nav-label">Overview</span>
              </NavLink>
            )}

            {/* BOOKS SECTION */}
            <div className="nav-section-header">
              <FiBookOpen /> <span className="nav-label">BOOKS</span>
            </div>

            <NavLink to="/books/admin/content" className={({ isActive }) => `nav-item ${isActive && !isBookCoversPage ? 'active' : ''}`}>
              <MdApps /> <span className="nav-label">Content</span>
            </NavLink>

            <NavLink to="/books/admin/content?tab=covers" className={({ isActive }) => `nav-item ${isActive && isBookCoversPage ? 'active' : ''}`}>
              <FiImage /> <span className="nav-label">Book Covers</span>
            </NavLink>

            {canAccessContentFeatures && (
              <NavLink to="/books/admin/display" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <FiEye /> <span className="nav-label">Display</span>
              </NavLink>
            )}

            {canAccessContentFeatures && (
              <NavLink to="/books/admin/popular" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <FiTrendingUp /> <span className="nav-label">Popular</span>
              </NavLink>
            )}

            {canAccessContentFeatures && (
              <NavLink to="/books/admin/recent" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <FiClock /> <span className="nav-label">Recent</span>
              </NavLink>
            )}

            {canAccessContentFeatures && (
              <NavLink to="/books/admin/sector-picks" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <FiLayers /> <span className="nav-label">Sectors</span>
              </NavLink>
            )}

            {canAccessContentFeatures && (
              <NavLink to="/books/admin/categories" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <FiFolder /> <span className="nav-label">Categories</span>
              </NavLink>
            )}

            <NavLink to="/books/admin/upload" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <FiUpload /> <span className="nav-label">Upload</span>
            </NavLink>

            {canAccessContentFeatures && (
              <>
                <NavLink to="/books/admin/auto-upload" className={({ isActive }) => `nav-item mobile-hidden-nav-item ${isActive ? 'active' : ''}`}>
                  <FiRefreshCw /> <span className="nav-label">Auto Upload</span>
                </NavLink>

                <NavLink to="/books/admin/auto-download" className={({ isActive }) => `nav-item mobile-hidden-nav-item ${isActive ? 'active' : ''}`}>
                  <FiDownload /> <span className="nav-label">Auto Download</span>
                </NavLink>

              </>
            )}

            {isAdmin && (
              <>
                <NavLink to="/books/admin/submissions" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <FiUpload /> <span className="nav-label">Submissions</span>
                  <NotificationBadge count={pendingSubmissions} />
                </NavLink>
              </>
            )}

            {/* SYSTEM SECTION */}
            {isAdmin && (
              <>
                <div className="nav-section-header">
                  <FiSettings /> <span className="nav-label">SYSTEM</span>
                </div>

                <NavLink to="/books/admin/send-emails" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <FiMail /> <span className="nav-label">Emails</span>
                </NavLink>


                <NavLink to="/books/admin/users" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <FiUsers /> <span className="nav-label">Users</span>
                </NavLink>

                <NavLink to="/books/admin/verify" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <FiCheck /> <span className="nav-label">Verify</span>
                </NavLink>


                <NavLink to="/books/admin/settings" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <FiSettings /> <span className="nav-label">Settings</span>
                </NavLink>

                <NavLink to="/books/admin/github-import" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <FiHardDrive /> <span className="nav-label">GitHub</span>
                </NavLink>
              </>
            )}
          </nav>

          {/* Collapse Button */}
          <button
            className="sidebar-toggle"
            onClick={() => setCollapsed(s => !s)}
          >
            {collapsed ? <FiChevronRight /> : <FiChevronLeft />}
          </button>
        </aside>

        {/* MOBILE BOTTOM BAR */}
        <nav className="admin-bottombar">
          {isAdmin && (
            <NavLink to="/books/admin" end className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
              <FiBarChart2 /> <span>Overview</span>
            </NavLink>
          )}

          <NavLink to="/books/admin/content" className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
            <MdApps /> <span>Content</span>
          </NavLink>

          {canAccessContentFeatures && (
            <NavLink to="/books/admin/display" className={({ isActive }) => `bottom-item mobile-hidden-bottom-item ${isActive ? 'active' : ''}`}>
              <FiEye /> <span>Display</span>
            </NavLink>
          )}

          {canAccessContentFeatures && (
            <NavLink to="/books/admin/categories" className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
              <FiFolder /> <span>Categories</span>
            </NavLink>
          )}

          <NavLink to="/books/admin/upload" className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
            <FiUpload /> <span>Upload</span>
          </NavLink>

          {isAdmin && (
            <NavLink to="/books/admin/verify" className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
              <FiCheck /> <span>Verify</span>
            </NavLink>
          )}

          {isAdmin && (
            <NavLink to="/books/admin/github-import" className={({ isActive }) => `bottom-item mobile-hidden-bottom-item ${isActive ? 'active' : ''}`}>
              <FiHardDrive /> <span>GitHub</span>
            </NavLink>
          )}

          {isAdmin && (
            <NavLink to="/books/admin/users" className={({ isActive }) => `bottom-item ${isActive ? 'active' : ''}`}>
              <FiUsers /> <span>Users</span>
            </NavLink>
          )}

          {canAccessContentFeatures && (
            <NavLink to="/books/admin/auto-upload" className={({ isActive }) => `bottom-item mobile-hidden-bottom-item ${isActive ? 'active' : ''}`}>
              <FiRefreshCw /> <span>Auto Upload</span>
            </NavLink>
          )}

          {canAccessContentFeatures && (
            <NavLink to="/books/admin/auto-download" className={({ isActive }) => `bottom-item mobile-hidden-bottom-item ${isActive ? 'active' : ''}`}>
              <FiDownload /> <span>Auto Download</span>
            </NavLink>
          )}

          <NavLink to="/books/admin/upload-history" className={({ isActive }) => `bottom-item mobile-hidden-bottom-item ${isActive ? 'active' : ''}`}>
            <FiClock /> <span>Upload History</span>
          </NavLink>

        </nav>

        {/* MAIN AREA */}
        <div className="admin-main">
          <header className="admin-topbar">
            <button
              className="back-link"
              onClick={() => navigate('/BookManagement')}
              aria-label="Back to Books"
              title="Back to Books"
            >
              <FiChevronLeft />
            </button>

            <div className="admin-breadcrumbs">
              {breadcrumbs.map((crumb, idx) => (
                <span key={`${crumb.label}-${idx}`} className="breadcrumb-item">
                  {crumb.to ? (
                    <Link to={crumb.to} className="breadcrumb-link">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="breadcrumb-current">{crumb.label}</span>
                  )}
                  {idx < breadcrumbs.length - 1 && <span className="breadcrumb-separator">/</span>}
                </span>
              ))}
            </div>

            <div className="spacer" />

            {userProfile && (
              <div className="admin-user-summary">
                <div className="admin-user-info">
                  <div className="admin-user-name">{userProfile.display_name || userProfile.full_name || userProfile.name || 'User'}</div>
                  <div className="admin-user-role">{userProfile.role ? userProfile.role.charAt(0).toUpperCase() + userProfile.role.slice(1) : 'Admin'}</div>
                </div>
                <div className="admin-user-avatar">
                  {userProfile.avatar_url ? (
                    <img 
                      src={userProfile.avatar_url} 
                      alt={userProfile.display_name || userProfile.full_name || userProfile.name || 'User'}
                      onError={(e) => {
                        e.target.style.display = 'none';
                        if (e.target.parentElement) {
                          const initials = (userProfile.display_name || userProfile.full_name || userProfile.name || '?').charAt(0).toUpperCase();
                          e.target.parentElement.textContent = initials;
                        }
                      }}
                    />
                  ) : (
                    <img src={profilePlaceholder} alt="Profile placeholder" />
                  )}
                </div>
              </div>
            )}
          </header>

          <main className="admin-content">
            <React.Suspense fallback={<div className="admin-loading">Loading...</div>}>
              <Routes>

                {/* Overview */}
                {isAdmin ? (
                  <Route index element={<Overview />} />
                ) : (
                  <Route index element={<Navigate to="content" replace />} />
                )}

                {/* Books Routes */}
                <Route path="content" element={<Content userProfile={userProfile} />} />
                {canAccessContentFeatures && (
                  <Route path="display" element={<Display userProfile={userProfile} />} />
                )}
                {canAccessContentFeatures && (
                  <Route path="popular" element={<Popular userProfile={userProfile} />} />
                )}
                {canAccessContentFeatures && (
                  <Route path="recent" element={<Recents userProfile={userProfile} />} />
                )}
                {canAccessContentFeatures && (
                  <Route path="sector-picks" element={<Sectors userProfile={userProfile} />} />
                )}
                {canAccessContentFeatures && (
                  <Route path="categories" element={<BookCategories userProfile={userProfile} />} />
                )}
                <Route path="upload" element={<Upload userProfile={userProfile} />} />
                <Route path="upload-history" element={<UploadHistoryPage userProfile={userProfile} />} />

                {canAccessContentFeatures && (
                  <>
                    <Route path="auto-upload" element={<AutoUpload userProfile={userProfile} />} />
                    <Route path="auto-download" element={<PastPapersAutoDownload userProfile={userProfile} />} />
                  </>
                )}

                {isAdmin && (
                  <>
                    <Route path="submissions" element={<Submissions userProfile={userProfile} />} />
                  </>
                )}

                {/* System Routes */}
                {isAdmin && (
                  <>
                    <Route path="send-emails" element={<SendEmails />} />
                    <Route path="users" element={<Users isSuperAdmin={isSuperAdmin} />} />
                    <Route path="verify" element={<Verify userProfile={userProfile} />} />
                    <Route path="users/:id" element={<UserDetails />} />
                    <Route path="users/:id/search" element={<UserSearchDetails />} />
                    <Route path="settings" element={<Settings userProfile={userProfile} />} />
                    <Route path="github-import" element={<GitHubFolderImport />} />
                  </>
                )}

                {/* Catch-all */}
                <Route path="*" element={<Navigate to={isAdmin ? "." : "content"} replace />} />
              </Routes>
            </React.Suspense>
          </main>
        </div>
      </div>
    </AdminUIProvider>
  );
};

export default BooksAdmin;

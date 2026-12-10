import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLocation, useNavigate } from 'react-router-dom';
import { FiSettings, FiShield, FiX } from 'react-icons/fi';
import { FaUser } from 'react-icons/fa';
import { toast } from 'react-toastify';
import { userCache } from "../../utils/cacheManager";
import { supabase } from "../Books/supabaseClient";
import { AuthModals } from "../../auth/AuthModals";
import { getCurrentUserProfile } from "../Admin/api";
import VerificationBadge from '../Admin/VerificationBadge';
import { pushBackAction, popBackAction } from '../Services/backNavigation';
import "./Profile.css";

const ProfilePlaceholder = ({ variant = "72", onClick }) => (
  <div
    className={`profile-placeholder profile-placeholder--${variant}${onClick ? ' profile-placeholder-clickable' : ''}`}
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    aria-label={onClick ? 'Add profile photo' : 'Profile placeholder'}
  >
    <FaUser className="profile-placeholder-icon" aria-hidden="true" />
  </div>
);

const ProfileAvatar = ({ profileImage, setProfileImage, authUser, avatarSize = "52", showUploadButton = true }) => {
  const fileInputRef = useRef(null);

  const getStoredUserProfile = (user) => {
    const key = user?.id ? `userProfile_${user.id}` : 'userProfile';
    try {
      const current = JSON.parse(localStorage.getItem(key) || '{}');
      if (current && Object.keys(current).length > 0) return current;
    } catch (error) {}

    try {
      return JSON.parse(localStorage.getItem('userProfile') || '{}');
    } catch (error) {
      return {};
    }
  };

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => setProfileImage(reader.result);
    reader.readAsDataURL(file);

    const prevStored = getStoredUserProfile(authUser);
    const prevAvatarUrl = prevStored?.avatar || authUser?.user_metadata?.avatar_url || authUser?.user_metadata?.picture || null;
    const extractPathFromUrl = (url) => {
      if (!url) return null;
      const marker = '/avatars/';
      const index = url.indexOf(marker);
      return index === -1 ? null : url.substring(index + marker.length);
    };
    const prevAvatarPath = extractPathFromUrl(prevAvatarUrl);

    const { data: { session } = {} } = await supabase.auth.getSession();
    const sessionUser = session?.user;
    if (!sessionUser?.id) {
      toast.info('Sign in to save your profile photo permanently');
      return;
    }

    try {
      const ext = file.name.split('.').pop();
      const fileName = `${sessionUser.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('user-avatars')
        .upload(fileName, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        const errMsg = uploadError.message || JSON.stringify(uploadError);
        toast.error('Avatar upload failed: ' + errMsg, { autoClose: 6000 });
        return;
      }

      const publicUrl = supabase.storage.from('user-avatars').getPublicUrl(fileName).data.publicUrl;
      try {
        await supabase.auth.updateUser({ data: { avatar_url: publicUrl } });
      } catch (error) {}

      const stored = getStoredUserProfile(sessionUser);
      const merged = { ...stored, avatar: publicUrl, avatar_path: fileName };
      const key = authUser?.id ? `userProfile_${authUser.id}` : 'userProfile';
      localStorage.setItem(key, JSON.stringify(merged));
      if (!authUser?.id) localStorage.setItem('userProfile', JSON.stringify(merged));

      try {
        const map = JSON.parse(localStorage.getItem('avatarsByEmail') || '{}');
        if (sessionUser.email) {
          map[sessionUser.email] = publicUrl;
          localStorage.setItem('avatarsByEmail', JSON.stringify(map));
        }
      } catch (error) {}

      try {
        await supabase
          .from('profiles')
          .update({ avatar_url: publicUrl, avatar_path: fileName })
          .eq('id', sessionUser.id);
      } catch (error) {}

      setProfileImage(publicUrl);

      try {
        if (prevAvatarPath && prevAvatarPath !== fileName) {
          await supabase.storage.from('user-avatars').remove([prevAvatarPath]);
        }
      } catch (error) {}
    } catch (error) {
      toast.error('Unexpected error saving avatar');
    }
  };

  return (
    <div className={`profile-pic-wrapper profile-pic-wrapper--${avatarSize}`}>
      {profileImage ? (
        <img
          src={profileImage}
          className={`${avatarSize === "34" ? "profile-avatar" : "profile-large"} profile-avatar--${avatarSize}${showUploadButton ? ' profile-avatar-clickable' : ''}`}
          alt="Profile"
          onClick={showUploadButton ? () => fileInputRef.current?.click() : undefined}
          onError={() => setProfileImage(null)}
        />
      ) : (
        <ProfilePlaceholder
          variant={avatarSize}
          onClick={showUploadButton ? () => fileInputRef.current?.click() : undefined}
        />
      )}
      {showUploadButton && (
        <input
          className="profile-avatar-input"
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleUpload}
        />
      )}
    </div>
  );
};

const readCachedProfile = () => {
  try {
    const cachedSession = JSON.parse(localStorage.getItem('somalux_session_cache') || 'null');
    const userId = cachedSession?.session?.user?.id;
    const storedKey = userId ? `userProfile_${userId}` : 'userProfile';
    const profile = JSON.parse(localStorage.getItem(storedKey) || localStorage.getItem('userProfile') || '{}');
    return profile && Object.keys(profile).length > 0 ? profile : null;
  } catch (error) {
    return null;
  }
};

const readCachedSessionUser = () => {
  try {
    return JSON.parse(localStorage.getItem('somalux_session_cache') || 'null')?.session?.user || null;
  } catch (error) {
    return null;
  }
};

const getUserProfileStorageKey = (user) => (user?.id ? `userProfile_${user.id}` : 'userProfile');

const getStoredUserProfile = (user) => {
  const key = getUserProfileStorageKey(user);
  try {
    const current = JSON.parse(localStorage.getItem(key) || '{}');
    if (current && Object.keys(current).length > 0) return current;
  } catch (error) {}

  try {
    return JSON.parse(localStorage.getItem('userProfile') || '{}');
  } catch (error) {
    return {};
  }
};

export const Profile = ({ user: propUser = null, pendingSubmissions = 0 }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [profileImage, setProfileImage] = useState(() => {
    const cachedProfile = readCachedProfile();
    return cachedProfile?.avatar_url || cachedProfile?.avatar || null;
  });
  const dropdownRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [authUser, setAuthUser] = useState(readCachedSessionUser);
  const [currentUserTier, setCurrentUserTier] = useState('basic');
  const [showActionsGrid, setShowActionsGrid] = useState(false);

  // Local state
  const [localUser, setLocalUser] = useState(readCachedProfile);
  const [notificationsCount, setNotificationsCount] = useState(0);

  // Auth modals
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  const FALLBACK = {
    name: "Get Started",
    email: "Youremail@gmail.com",
    libraryId: "LBX-29475",
    membership: "Premium Plan",
    favorites: 0,
    wishlist: 0,
    notifications: 0,
  };

  const setStoredUserProfile = useCallback((user, data) => {
    const key = getUserProfileStorageKey(user);
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {}

    if (!user?.id) {
      try {
        localStorage.setItem('userProfile', JSON.stringify(data));
      } catch (e) {}
    }
  }, []);

  const loadAvatar = async (url, retryCount = 0) => {
    if (!url) {
      return null;
    }
    
    
    // For simplicity, just use the avatar URL directly
    // The backend will handle caching and proxy if needed
    setProfileImage(url);
    return url;
  };

  const markProfileActive = async (user) => {
    if (!user || !user.id) return;
    try {
      const nowIso = new Date().toISOString();
      // Non-blocking fire-and-forget profile update
      await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email,
            full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || null,
            is_active: true,
            last_active_at: nowIso,
            deactivated_at: null,
          },
          { returning: 'minimal' }
        );
    } catch {
    }
  };

  const markProfileSignedOut = async (user) => {
    if (!user || !user.id) return;
    try {
      const nowIso = new Date().toISOString();
      // Non-blocking fire-and-forget profile update
      await supabase
        .from('profiles')
        .update({
          is_active: false,
          deactivated_at: nowIso,
        })
        .eq('id', user.id);
    } catch {
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Prevent body scroll when Actions Grid modal is open
  useEffect(() => {
    document.body.classList.toggle('profile-actions-grid-open', showActionsGrid);
    return () => document.body.classList.remove('profile-actions-grid-open');
  }, [showActionsGrid]);

  // Load data from storage
  const loadDataFromStorage = useCallback(() => {
    try {
      const currentUser = authUser || JSON.parse(localStorage.getItem('somalux_current_session') || '{}')?.user || null;
      const stored = getStoredUserProfile(currentUser);
      if (stored && Object.keys(stored).length > 0) setLocalUser(stored);
      else setLocalUser(userCache.get("current_user") || null);
      try {
        const parsed = stored && Object.keys(stored).length > 0 ? stored : null;
        if (parsed && parsed.avatar) setProfileImage(parsed.avatar);
      } catch (e) {}
    } catch (e) {}

    try {
      const wl = JSON.parse(localStorage.getItem("bookWishlist") || "[]");
      if (!Array.isArray(wl)) {
        setNotificationsCount(Number(localStorage.getItem("notifications") || 0));
      }
    } catch (e) {}

    try {
      setNotificationsCount(Number(localStorage.getItem("notifications") || 0));
    } catch (e) {}
  }, [authUser]);

  useEffect(() => {
    loadDataFromStorage();

    const handleStorage = () => loadDataFromStorage();
    window.addEventListener("storage", handleStorage);
    window.addEventListener("wishlistChanged", handleStorage);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("wishlistChanged", handleStorage);
    };
  }, [loadDataFromStorage]);

  // Fetch subscription tier
  useEffect(() => {
    const fetchUserTier = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setCurrentUserTier('basic');
          return;
        }

        const { data: profile, error } = await supabase
          .from('profiles')
          .select('subscription_tier')
          .eq('id', user.id)
          .single();

        if (error) {
          setCurrentUserTier('basic');
          return;
        }

        setCurrentUserTier(profile?.subscription_tier || 'basic');
      } catch (err) {
        setCurrentUserTier('basic');
      }
    };

    if (authUser?.id) {
      fetchUserTier();
    }
  }, [authUser?.id]);

  // Auth initialization - fetch full profile from Supabase
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data?.session?.user || null;
      setAuthUser(user);

      if (user) {
        try {
          const fullProfile = await getCurrentUserProfile();

          const avatarUrl = fullProfile?.avatar_url || user.user_metadata?.avatar_url || user.user_metadata?.picture || null;
          
          if (avatarUrl) {
            setProfileImage(avatarUrl);
          } 

          const authUserData = {
            name: fullProfile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
            email: user.email,
            libraryId: user.id?.substring(0, 8).toUpperCase() || 'LBX-XXXX',
            membership: 'Premium Plan',
            role: fullProfile?.role || 'user',
            avatar: avatarUrl,
            avatar_url: avatarUrl,
          };
          
          setLocalUser(authUserData);
          setStoredUserProfile(user, authUserData);
          markProfileActive(user);

          // Load the avatar
          if (avatarUrl) {
            await loadAvatar(avatarUrl);
          }
        } catch (e) {
          // Still set a fallback user
          const authUserData = {
            name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
            email: user.email,
            libraryId: user.id?.substring(0, 8).toUpperCase() || 'LBX-XXXX',
            membership: 'Premium Plan',
            avatar: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
            avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
          };
          setLocalUser(authUserData);
          setStoredUserProfile(user, authUserData);
        }
      }
    })();

    let isMounted = true;
    const { data: { subscription } = {} } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!isMounted) return;
      
      const user = session?.user || null;
      setAuthUser(user);
      
      if (user) {
        try {
          const fullProfile = await getCurrentUserProfile();

          const avatarUrl = fullProfile?.avatar_url || user.user_metadata?.avatar_url || user.user_metadata?.picture || null;
          
          if (avatarUrl) {
            setProfileImage(avatarUrl);
          }

          const authUserData = {
            name: fullProfile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
            email: user.email,
            libraryId: user.id?.substring(0, 8).toUpperCase() || 'LBX-XXXX',
            membership: 'Premium Plan',
            role: fullProfile?.role || 'user',
            avatar: avatarUrl,
            avatar_url: avatarUrl,
          };
          setLocalUser(authUserData);
          setStoredUserProfile(user, authUserData);

          if (avatarUrl || user.user_metadata?.avatar_url || user.user_metadata?.picture) {
            const finalAvatar = avatarUrl || user.user_metadata?.avatar_url || user.user_metadata?.picture;
            loadAvatar(finalAvatar).catch(() => {});

            (async () => {
              try {
                const { error } = await supabase
                  .from('profiles')
                  .upsert({
                    id: user.id,
                    email: user.email,
                    avatar_url: finalAvatar,
                    full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || null,
                    display_name: user.user_metadata?.full_name || user.email?.split('@')[0] || null,
                    updated_at: new Date().toISOString(),
                  }, { onConflict: 'id' });
                if (error) {}
              } catch (e) {
              }
            })();
          }

          // Non-blocking profile marking
          markProfileActive(user);
        } catch {
          // Fallback user data
          const authUserData = {
            name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
            email: user.email,
            libraryId: user.id?.substring(0, 8).toUpperCase() || 'LBX-XXXX',
            membership: 'Premium Plan',
            avatar: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
            avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
          };
          setLocalUser(authUserData);
          setStoredUserProfile(user, authUserData);
        }
      } else {
        // User logged out - only clear UI state, DO NOT mark as signed out in database
        // (markProfileSignedOut should only be called when user explicitly clicks sign out button)
        setLocalUser(null);
        try {
          const keys = Object.keys(localStorage);
          keys.forEach((key) => {
            if (key === 'userProfile' || key.startsWith('userProfile_')) {
              localStorage.removeItem(key);
            }
          });
        } catch (e) {}
        setProfileImage(null);
      }
      window.dispatchEvent(new CustomEvent("authChanged", { detail: { user } }));
    });


    return () => {
      isMounted = false;
      try {
        subscription?.unsubscribe?.();
      } catch (e) {}
    };
  }, [setStoredUserProfile]);

  // Display values
  const displayedName = authUser?.user_metadata?.full_name || authUser?.email?.split('@')[0] || localUser?.name || propUser?.name || FALLBACK.name;
  const displayedEmail = authUser?.email || localUser?.email || propUser?.email || FALLBACK.email;
  const displayedMembership = localUser?.membership || propUser?.membership || (authUser ? 'Premium Plan' : FALLBACK.membership);

  const favorites = localUser?.favorites || 0;
  const notifications = notificationsCount || localUser?.notifications || 0;

  const totalBadgeCount = (favorites || 0) + (notifications || 0);

  return (
    <>
      <div className="chrome-profile" ref={dropdownRef}>
      {/* Trigger */}
      <button
        className="profile-trigger"
        onClick={() => navigate('/profile', { state: { backgroundLocation: location } })}
        aria-label="Open profile"
      >
        {authUser && profileImage ? (
          <img
            className="profile-trigger-avatar"
            src={profileImage}
            alt=""
            onError={() => setProfileImage(null)}
          />
        ) : (
          <FaUser className="profile-trigger-icon" aria-hidden="true" />
        )}
        {totalBadgeCount > 0 && (
          <span className="notif-badge">{totalBadgeCount > 999 ? "999+" : totalBadgeCount}</span>
        )}
      </button>

      {/* Dropdown */}
      {isOpen && (
        <div className="chrome-dropdown">
          {/* Profile Header */}
          <div className="profile-dropdown-header">
            <div className="profile-dropdown-header-row">
              {/* Avatar & Info */}
              <div className="profile-dropdown-account">
                {/* Avatar */}
                <div className="profile-dropdown-avatar">
                  <ProfileAvatar
                    profileImage={profileImage}
                    setProfileImage={setProfileImage}
                    authUser={authUser}
                    avatarSize="52"
                    showUploadButton={true}
                  />
                </div>

                {/* User Info */}
                <div className="profile-dropdown-user-info">
                  <h4 className="profile-dropdown-name">{displayedName}</h4>
                  <p className="profile-dropdown-email">{displayedEmail}</p>
                  {currentUserTier !== 'basic' && (
                    <div className="profile-dropdown-membership">
                      {displayedMembership}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Actions & Auth Section - Right below profile */}
            <div className="profile-auth-actions">
              {/* Auth Button */}
              {!authUser && (
                <button
                  className="profile-sign-in-button"
                  onClick={() => setShowAuthModal(true)}
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          {/* Profile actions */}
          {authUser && (
            <div className="profile-actions-section">
              <div className="profile-actions-grid">
                {/* Settings action */}
                <div className="profile-action-column">
                {/* Settings */}
                <button
                  className="profile-action-button"
                  type="button"
                  aria-label="Settings"
                  title="Settings"
                  onClick={() => {
                    navigate('/settings');
                  }}
                >
                  <FiSettings className="profile-action-icon" aria-hidden="true" />
                  <span>Settings</span>
                </button>

                {(localUser?.role === 'admin' || localUser?.role === 'editor' ||
                  ['campuslives254@gmail.com', 'paltechsomalux@gmail.com', 'eliblearning@gmail.com']
                    .includes(authUser.email?.toLowerCase())) && (
                  <button
                    className="profile-action-button profile-action-button-admin"
                    type="button"
                    aria-label="Admin dashboard"
                    title="Admin dashboard"
                    onClick={() => {
                      setShowActionsGrid(false);
                      setIsOpen(false);
                      navigate('/books/admin');
                    }}
                  >
                    <FiShield className="profile-action-icon" aria-hidden="true" />
                    <span>{localUser?.role === 'editor' ? 'Editor' : 'Admin'}</span>
                    {pendingSubmissions > 0 && (
                      <span className="profile-pending-badge">
                        {pendingSubmissions > 99 ? '99+' : pendingSubmissions}
                      </span>
                    )}
                  </button>
                )}

                </div>
              </div>
            </div>
          )}

          {/* Main Content Area */}
        </div>
      )}

      {/* Auth Modals */}
      <AuthModals
        showAuthModal={showAuthModal}
        setShowAuthModal={setShowAuthModal}
        showSignOutModal={showSignOutModal}
        setShowSignOutModal={setShowSignOutModal}
        authUser={authUser}
        setAuthUser={setAuthUser}
        markProfileSignedOut={markProfileSignedOut}
      />

      </div>

    </>
  );

};

export const ProfilePage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isVisible, setIsVisible] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);
  const closeTimeoutRef = useRef(null);
  const [authUser, setAuthUser] = useState(readCachedSessionUser);
  const [localUser, setLocalUser] = useState(readCachedProfile);
  const [profileImage, setProfileImage] = useState(() => {
    const profile = readCachedProfile();
    return profile?.avatar_url || profile?.avatar || null;
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  const markProfileSignedOut = async (user) => {
    if (!user?.id) return;
    try {
      await supabase
        .from('profiles')
        .update({
          is_active: false,
          deactivated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
    } catch (error) {
    }
  };

  useEffect(() => {
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => setIsVisible(true));
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  const finishClose = useCallback(() => {
    if (!isClosingRef.current) return;
    if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
    if (location.state?.backgroundLocation) navigate(-1);
    else navigate('/BookManagement');
  }, [location.state, navigate]);

  const closePage = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    closeTimeoutRef.current = window.setTimeout(finishClose, 560);
  }, [finishClose]);

  useEffect(() => {
    pushBackAction(closePage);
    return () => {
      popBackAction(closePage);
      if (closeTimeoutRef.current) window.clearTimeout(closeTimeoutRef.current);
    };
  }, [closePage]);

  useEffect(() => {
    let isMounted = true;

    const syncUser = async (user) => {
      if (!isMounted) return;
      setAuthUser(user || null);
      if (!user) {
        setLocalUser(null);
        setProfileImage(null);
        return;
      }

      try {
        const profile = await getCurrentUserProfile();
        if (!isMounted) return;
        const cachedProfile = readCachedProfile();
        const avatar = profile?.avatar_url || profile?.avatar || cachedProfile?.avatar_url || cachedProfile?.avatar ||
          user.user_metadata?.avatar_url || user.user_metadata?.picture || null;
        const userProfile = {
          ...profile,
          name: profile?.full_name || user.user_metadata?.full_name || user.email?.split('@')[0] || 'User',
          email: user.email,
          avatar,
          avatar_url: avatar,
        };
        setLocalUser(userProfile);
        setProfileImage(avatar);
      } catch (error) {
        const cached = readCachedProfile();
        setLocalUser(cached);
        setProfileImage(cached?.avatar_url || cached?.avatar || user.user_metadata?.avatar_url || null);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      void syncUser(data?.session?.user || null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user || null);
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe?.();
    };
  }, []);

  const displayedName = authUser?.user_metadata?.full_name || authUser?.email?.split('@')[0] || localUser?.name || 'Get Started';
  const displayedEmail = authUser?.email || localUser?.email || 'Sign in to your account';
  const isAdmin = localUser?.role === 'admin' || localUser?.role === 'editor' ||
    ['campuslives254@gmail.com', 'paltechsomalux@gmail.com', 'eliblearning@gmail.com'].includes(authUser?.email?.toLowerCase());

  const openSettings = () => {
    navigate('/settings');
  };

  const openPremium = () => {
    navigate('/settings', { state: { openPremium: true } });
  };

  return (
    <main
      className={`profile-page${isVisible ? ' profile-page-visible' : ''}${isClosing ? ' profile-page-closing' : ''}`}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'transform') finishClose();
      }}
    >
      <div className="profile-page-content">
        <header className="profile-page-header">
          <div className="profile-page-account">
            {authUser ? (
              <ProfileAvatar
                profileImage={profileImage}
                setProfileImage={setProfileImage}
                authUser={authUser}
                avatarSize="56"
                showUploadButton={true}
              />
            ) : (
              <ProfilePlaceholder variant="56" />
            )}
            <div className="profile-page-identity">
              <h1>{displayedName}</h1>
              <p>{displayedEmail}</p>
              <button
                className={`profile-page-auth-button${authUser ? ' profile-page-auth-button--signout' : ' profile-page-auth-button--login'}`}
                type="button"
                onClick={() => authUser ? setShowSignOutModal(true) : setShowAuthModal(true)}
              >
                {authUser ? 'Log out' : 'Login'}
              </button>
            </div>
          </div>
          <button
            className="profile-page-close"
            onClick={closePage}
            aria-label="Close profile"
          >
            <FiX className="profile-page-close-icon" aria-hidden="true" />
          </button>
        </header>

        <nav className="profile-page-menu" aria-label="Profile menu">
          <button className="profile-page-menu-row" onClick={openSettings}>
            <FiSettings className="profile-page-menu-icon" aria-hidden="true" />
            <span>Settings</span>
          </button>
          <button className="profile-page-menu-row" onClick={openPremium}>
            <div className="profile-page-menu-icon-slot" aria-hidden="true">
              <VerificationBadge tier="premium" size="xl" showTooltip={false} />
            </div>
            <span>Premium</span>
          </button>
          {isAdmin && (
            <button className="profile-page-menu-row" onClick={() => navigate('/books/admin')}>
              <FiShield className="profile-page-menu-icon" aria-hidden="true" />
              <span>{localUser?.role === 'editor' ? 'Editor dashboard' : 'Admin dashboard'}</span>
            </button>
          )}
        </nav>

      </div>

      <AuthModals
        showAuthModal={showAuthModal}
        setShowAuthModal={setShowAuthModal}
        showSignOutModal={showSignOutModal}
        setShowSignOutModal={setShowSignOutModal}
        authUser={authUser}
        setAuthUser={setAuthUser}
        markProfileSignedOut={markProfileSignedOut}
      />
    </main>
  );
};
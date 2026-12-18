import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchProfiles, updateUserTier } from '../api';
import { useAdminUI } from '../Context/AdminUIContext';
import { FiCheck, FiAward, FiChevronDown, FiFilter, FiStar, FiSearch } from 'react-icons/fi';
import VerificationBadge from './VerificationBadge';
import profilePlaceholder from '../../../Assets/user-profile.svg';
import './Verify.css';

const highlightSearchText = (text, searchText) => {
  const value = String(text || '');
  const query = String(searchText || '').trim();
  if (!query) return value;

  const lowerValue = value.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const parts = [];
  let start = 0;
  let matchIndex = lowerValue.indexOf(lowerQuery, start);

  while (matchIndex !== -1) {
    if (matchIndex > start) parts.push(value.slice(start, matchIndex));
    parts.push(
      <span className="admin-search-match" key={`${matchIndex}-${query}`}>
        {value.slice(matchIndex, matchIndex + query.length)}
      </span>
    );
    start = matchIndex + query.length;
    matchIndex = lowerValue.indexOf(lowerQuery, start);
  }

  if (start === 0) return value;
  if (start < value.length) parts.push(value.slice(start));
  return parts;
};

const TierDropdown = ({ value, disabled, onChange }) => {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState(null);
  const menuRef = useRef(null);
  const panelRef = useRef(null);
  const options = [
    ['basic', 'Basic'],
    ['premium', 'Premium'],
    ['premium_pro', 'PremPro']
  ];
  const selectedLabel = options.find(([optionValue]) => optionValue === value)?.[1] || 'Basic';

  useEffect(() => {
    const closeMenu = (event) => {
      if (
        menuRef.current && !menuRef.current.contains(event.target) &&
        panelRef.current && !panelRef.current.contains(event.target)
      ) setOpen(false);
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, []);

  const toggleMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const button = menuRef.current?.querySelector('.users-filter-trigger');
    if (button) {
      const rect = button.getBoundingClientRect();
      setMenuPosition({ top: rect.bottom + 5, left: rect.right - 160 });
    }
    setOpen(true);
  };

  return (
    <div className="users-filter-menu verify-tier-dropdown" ref={menuRef}>
      <button
        type="button"
        className={`users-filter-trigger${open ? ' is-open' : ''}`}
        onClick={toggleMenu}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <span>{selectedLabel}</span>
        <FiChevronDown className="users-filter-chevron" />
      </button>
      {open && menuPosition && createPortal(
        <div
          className="users-filter-panel verify-tier-portal-panel"
          role="menu"
          ref={panelRef}
          style={{ top: menuPosition.top, left: menuPosition.left }}
        >
          {options.map(([optionValue, label]) => (
            <button
              type="button"
              role="menuitem"
              className={`users-filter-option${value === optionValue ? ' is-selected' : ''}`}
              onClick={() => {
                onChange(optionValue);
                setOpen(false);
              }}
              key={optionValue}
            >
              <span>{label}</span>
              {value === optionValue && <FiCheck />}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
};

const Verify = ({ userProfile }) => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [updating, setUpdating] = useState({});
  const [tierMenuOpen, setTierMenuOpen] = useState(false);
  const tierMenuRef = useRef(null);

  const { showToast } = useAdminUI();
  const ADMIN_EMAILS = ['campuslives254@gmail.com', 'paltechsomalux@gmail.com', 'eliblearning@gmail.com'];
  const isAdmin = userProfile?.role === 'admin' || ADMIN_EMAILS.includes(userProfile?.email);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(count / pageSize)), [count, pageSize]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const allProfiles = await fetchProfiles();
      
      const profiles = (allProfiles || [])
        .filter(p => p && p.id) // Ensure valid profiles
        .map(p => {
          return {
            ...p,
            display_name: p.full_name || p.email,
            subscription_tier: p.subscription_tier || 'basic',
            subscription_started_at: p.subscription_started_at,
            subscription_expires_at: p.subscription_expires_at,
            avatar_url: p.avatar_url
          };
        });
      
      setRows(profiles);
      setCount(profiles.length);
    } catch (error) {
      showToast({ type: 'error', message: 'Failed to load users.' });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (userProfile) {
      load();
    }
  }, [load, userProfile]);

  useEffect(() => {
    const closeTierMenu = (event) => {
      if (tierMenuRef.current && !tierMenuRef.current.contains(event.target)) {
        setTierMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeTierMenu);
    return () => document.removeEventListener('mousedown', closeTierMenu);
  }, []);

  const filteredRows = useMemo(() => {
    return rows.filter(u => {
      const matchSearch = !search || 
        (u.email && u.email.toLowerCase().includes(search.toLowerCase())) ||
        (u.display_name && u.display_name.toLowerCase().includes(search.toLowerCase()));
      const matchTier = !tierFilter || u.subscription_tier === tierFilter;
      return matchSearch && matchTier;
    });
  }, [rows, search, tierFilter]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page, pageSize]);

  const updateTier = async (userId, newTier) => {
    setUpdating(s => ({ ...s, [userId]: true }));
    try {
      const updatedUser = await updateUserTier(userId, newTier);
      setRows((currentRows) => currentRows.map((row) => (
        row.id === userId
          ? {
              ...row,
              subscription_tier: updatedUser?.subscription_tier || newTier,
              subscription_started_at: updatedUser?.subscription_started_at || new Date().toISOString(),
            }
          : row
      )));
    } catch (error) {
      showToast({ type: 'error', message: `Failed to update user tier: ${error?.message || 'Unknown error'}` });
    } finally {
      setUpdating(s => ({ ...s, [userId]: false }));
    }
  };

  const getTierBadge = (tier) => {
    switch (tier) {
      case 'premium':
        return { icon: <FiCheck />, color: '#2196F3', label: 'Premium', bgColor: 'rgba(33, 150, 243, 0.1)' };
      case 'premium_pro':
        return { icon: <FiAward />, color: '#FFD700', label: 'PremPro', bgColor: 'rgba(255, 215, 0, 0.1)' };
      default:
        return { icon: <FiStar />, color: '#8696a0', label: 'Basic', bgColor: 'rgba(134, 150, 160, 0.05)' };
    }
  };

  const tierLabel = tierFilter
    ? tierFilter === 'premium_pro' ? 'PremPro' : tierFilter.charAt(0).toUpperCase() + tierFilter.slice(1)
    : 'Filters';

  if (!isAdmin) {
    return (
      <div className="verify-message verify-message--access">
        You don't have permission to access this page.
      </div>
    );
  }

  if (loading) {
    return <div className="verify-message">Loading...</div>;
  }

  return (
    <div className="verify-page">
      <div className="verify-header">
        <h2>Verify Users</h2>
        <p>
          Manage user subscription tiers and verification status
        </p>
      </div>

      {/* Filters */}
      <div className="verify-controls">
        <div className="verify-search-control">
          <FiSearch className="verify-search-icon" />
          <input
            type="search"
            enterKeyHint="search"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            className="verify-search-input"
          />
        </div>
        <div className="users-filter-menu verify-tier-menu" ref={tierMenuRef}>
          <button
            type="button"
            className={`users-filter-trigger${tierMenuOpen ? ' is-open' : ''}`}
            onClick={() => setTierMenuOpen((open) => !open)}
            aria-expanded={tierMenuOpen}
            aria-haspopup="menu"
          >
            <FiFilter />
            <span>{tierLabel}</span>
            <FiChevronDown className="users-filter-chevron" />
          </button>
          {tierMenuOpen && (
            <div className="users-filter-panel" role="menu">
              {[
                ['', 'All tiers'],
                ['basic', 'Basic'],
                ['premium', 'Premium'],
                ['premium_pro', 'PremPro']
              ].map(([value, label]) => (
                <button
                  type="button"
                  role="menuitem"
                  className={`users-filter-option${tierFilter === value ? ' is-selected' : ''}`}
                  onClick={() => {
                    setTierFilter(value);
                    setTierMenuOpen(false);
                  }}
                  key={value || 'all-tiers'}
                >
                  <span>{label}</span>
                  {tierFilter === value && <FiCheck />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="verify-table-scroll">
        <table className="verify-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Email</th>
              <th>Tier</th>
              <th>Started</th>
              <th>Change Tier</th>
            </tr>
          </thead>
          <tbody>
            {paginatedRows.length === 0 ? (
              <tr>
                <td className="verify-empty-cell" colSpan={6}>
                  No users found
                </td>
              </tr>
            ) : (
              paginatedRows.map((u, idx) => {
                const rowNum = (page - 1) * pageSize + idx + 1;
                const tier = getTierBadge(u.subscription_tier);
                return (
                  <tr key={u.id}>
                    <td className="verify-row-number">
                      {rowNum}
                    </td>
                    <td>
                      <div className="verify-name-cell">
                        <div className="verify-avatar">
                          {u.avatar_url ? (
                            <img
                              src={u.avatar_url}
                              alt={u.display_name || u.email || 'User avatar'}
                              className="verify-avatar-image"
                              onError={(e) => {
                                // Fallback if image fails to load
                                e.target.style.display = 'none';
                                if (e.target.parentElement) {
                                  const initials = (u.display_name || u.email || '?').charAt(0).toUpperCase();
                                  e.target.parentElement.textContent = initials;
                                }
                              }}
                            />
                          ) : (
                            <img src={profilePlaceholder} alt="Profile placeholder" className="verify-avatar-image" />
                          )}
                          {u.uploadCount > 0 && (
                            <div className="verify-upload-count">
                              {u.uploadCount > 99 ? '99+' : u.uploadCount}
                            </div>
                          )}
                          {(u.subscription_tier === 'premium' || u.subscription_tier === 'premium_pro') && (
                            <div className="verify-badge-overlay">
                              <VerificationBadge tier={u.subscription_tier} size="sm" showLabel={false} showTooltip={true} />
                            </div>
                          )}
                        </div>
                        <span>{highlightSearchText(u.display_name || '—', search)}</span>
                      </div>
                    </td>
                    <td className="verify-email-cell">{highlightSearchText(u.email, search)}</td>
                    <td>
                      <div className={`verify-tier-badge verify-tier-badge--${u.subscription_tier || 'basic'}`}>
                        <VerificationBadge
                          tier={u.subscription_tier}
                          size="sm"
                          showLabel={false}
                          showTooltip={true}
                        />
                        <span className="verify-tier-label">{tier.label}</span>
                      </div>
                    </td>
                    <td className="verify-started-cell">
                      {u.subscription_started_at 
                        ? new Date(u.subscription_started_at).toLocaleDateString()
                        : '—'}
                    </td>
                    <td>
                      <TierDropdown
                        value={u.subscription_tier}
                        onChange={(newTier) => updateTier(u.id, newTier)}
                        disabled={updating[u.id]}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && <div className="verify-pagination">
        <button className="verify-pagination-button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Prev</button>
        <span className="verify-pagination-label">Page {page} of {totalPages} ({filteredRows.length} users)</span>
        <button className="verify-pagination-button" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next</button>
      </div>}
    </div>
  );
};

export default Verify;

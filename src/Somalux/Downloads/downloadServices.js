import { API_URL as API_BASE } from '../../config';
import { supabase } from '../Books/supabaseClient';

const DOWNLOAD_FOLDER_KEY = 'selectedDownloadFolder';
const DOWNLOAD_FOLDERS_HISTORY_KEY = 'downloadFoldersHistory';
const CUSTOM_FOLDERS_KEY = 'customDownloadFolders';
const DEFAULT_FOLDER = 'Downloads';

export const getSelectedFolder = () => {
  try {
    const folder = localStorage.getItem(DOWNLOAD_FOLDER_KEY);
    return folder || DEFAULT_FOLDER;
  } catch (err) {
    return DEFAULT_FOLDER;
  }
};

export const setSelectedFolder = (folderPath) => {
  try {
    localStorage.setItem(DOWNLOAD_FOLDER_KEY, folderPath);
    addToFolderHistory(folderPath);
  } catch (err) {
  }
};

export const getFolderHistory = () => {
  try {
    const history = localStorage.getItem(DOWNLOAD_FOLDERS_HISTORY_KEY);
    return history ? JSON.parse(history) : [];
  } catch (err) {
    return [];
  }
};

export const addToFolderHistory = (folderPath) => {
  try {
    const history = getFolderHistory();
    const filtered = history.filter(f => f !== folderPath);
    const updated = [folderPath, ...filtered].slice(0, 10);
    localStorage.setItem(DOWNLOAD_FOLDERS_HISTORY_KEY, JSON.stringify(updated));
  } catch (err) {
  }
};

export const clearFolderHistory = () => {
  try {
    localStorage.removeItem(DOWNLOAD_FOLDERS_HISTORY_KEY);
  } catch (err) {
  }
};

export const getCustomFolders = () => {
  try {
    const customFolders = localStorage.getItem(CUSTOM_FOLDERS_KEY);
    return customFolders ? JSON.parse(customFolders) : [];
  } catch (err) {
    return [];
  }
};

export const addCustomFolder = (folderPath, folderName = null) => {
  try {
    const customFolders = getCustomFolders();
    const exists = customFolders.some(f => f.path === folderPath);
    if (exists) {
      return;
    }

    const name = folderName || getFolderName(folderPath);
    const newFolder = {
      name,
      path: folderPath,
      size: 0,
      created: new Date().toISOString()
    };

    const updated = [...customFolders, newFolder];
    localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(updated));
  } catch (err) {
  }
};

export const removeCustomFolder = (folderPath) => {
  try {
    const customFolders = getCustomFolders();
    const filtered = customFolders.filter(f => f.path !== folderPath);
    localStorage.setItem(CUSTOM_FOLDERS_KEY, JSON.stringify(filtered));
  } catch (err) {
  }
};

export const fetchAvailableFolders = async () => {
  try {
    const defaultFolders = getDefaultFolders();
    const customFolders = getCustomFolders();
    const allFolders = [...defaultFolders, ...customFolders];

    try {
      const response = await fetch(`${API_BASE}/api/elib/download-folders`);
      if (!response.ok) {
        return allFolders;
      }

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        return allFolders;
      }

      const data = await response.json();
      if (data.ok && Array.isArray(data.folders)) {
        return [...data.folders, ...customFolders];
      }
    } catch (apiErr) {
    }

    return allFolders;
  } catch (err) {
    return getDefaultFolders();
  }
};

export const getDefaultFolders = () => [
  { name: 'Downloads', path: 'Downloads', size: 0 },
  { name: 'Documents', path: 'Documents', size: 0 },
  { name: 'Books', path: 'Books', size: 0 },
  { name: 'Past Papers', path: 'Past Papers', size: 0 },
  { name: 'Research', path: 'Research', size: 0 }
];

export const createDownloadFolder = async (folderName, parentFolder = null) => {
  try {
    const response = await fetch(`${API_BASE}/api/elib/download-folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        folderName: folderName.trim(),
        parentFolder: parentFolder || getSelectedFolder()
      })
    });

    const data = await response.json();
    if (data.ok) {
      setSelectedFolder(data.folderPath);
      return { ok: true, folderPath: data.folderPath, folder: data.folder };
    }
    return { ok: false, error: data.error || 'Failed to create folder' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const validateFolder = async (folderPath) => {
  try {
    const response = await fetch(`${API_BASE}/api/elib/download-folders/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderPath })
    });

    const data = await response.json();
    return data.ok || false;
  } catch (err) {
    return false;
  }
};

export const getUserFolderPreferences = async () => {
  try {
    const response = await fetch(`${API_BASE}/api/elib/download-folders/preferences`);
    const data = await response.json();
    return data.ok ? data.preferences : { defaultFolder: DEFAULT_FOLDER, folders: [] };
  } catch (err) {
    return { defaultFolder: DEFAULT_FOLDER, folders: [] };
  }
};

export const saveUserFolderPreferences = async (preferences) => {
  try {
    const response = await fetch(`${API_BASE}/api/elib/download-folders/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(preferences)
    });

    const data = await response.json();
    return data.ok || false;
  } catch (err) {
    return false;
  }
};

export const formatFolderPath = (folderPath) => {
  if (!folderPath) return DEFAULT_FOLDER;

  let formatted = folderPath.replace(/\\/g, '/');
  formatted = formatted.replace(/^\/+|\/+$/g, '');
  formatted = formatted.replace(/\/+/g, '/');
  return formatted || DEFAULT_FOLDER;
};

export const getFolderName = (folderPath) => {
  if (!folderPath) return DEFAULT_FOLDER;
  const parts = folderPath.split('/').filter(p => p);
  return parts[parts.length - 1] || DEFAULT_FOLDER;
};

export const buildFolderPath = (parentFolder, childFolder) => {
  if (!parentFolder) return childFolder;
  if (!childFolder) return parentFolder;
  return `${parentFolder.replace(/\/+$/, '')}/${childFolder}`;
};

const DAILY_DOWNLOAD_LIMIT_FREE = 1;
const DAILY_DOWNLOAD_LIMIT_PREMIUM = 999;
const STORAGE_KEY = 'somalux_daily_downloads';

const getTodayKey = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
};

const getTodayDownloadCount = () => {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return data[getTodayKey()] || 0;
  } catch {
    return 0;
  }
};

const incrementDownloadCount = () => {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const todayKey = getTodayKey();
    data[todayKey] = (data[todayKey] || 0) + 1;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return data[todayKey];
  } catch {
    return 1;
  }
};

export const checkDownloadLimit = (user) => {
  if (!user) {
    return { allowed: true, remaining: 999, limit: 999 };
  }

  const tier = user.subscription_tier || 'basic';
  const isBasic = tier === 'basic';
  const limit = isBasic ? DAILY_DOWNLOAD_LIMIT_FREE : DAILY_DOWNLOAD_LIMIT_PREMIUM;
  const currentCount = getTodayDownloadCount();
  const remaining = Math.max(0, limit - currentCount);

  if (currentCount >= limit) {
    return {
      allowed: false,
      remaining: 0,
      limit,
      error: isBasic
        ? `You've reached your daily limit of ${limit} downloads for today.`
        : `You've reached your download limit for today.`
    };
  }

  return { allowed: true, remaining, limit };
};

export const recordDownload = async (user, itemType, itemId, itemName) => {
  try {
    incrementDownloadCount();

    if (user && user.id && supabase) {
      try {
        await supabase
          .from('download_history')
          .insert({
            user_id: user.id,
            item_type: itemType,
            item_id: itemId,
            item_name: itemName,
            downloaded_at: new Date().toISOString(),
          });
      } catch (supabaseError) {
      }
    }

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getTodayDownloadHistory = async (user) => {
  if (!user || !user.id || !supabase) {
    return [];
  }

  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
      .from('download_history')
      .select('*')
      .eq('user_id', user.id)
      .gte('downloaded_at', today.toISOString())
      .order('downloaded_at', { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    return [];
  }
};

export const resetDailyDownloads = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export async function recordBookDownload({ userId, bookId, ipAddress = null }) {
  try {
    if (!userId || !bookId) {
      throw new Error('userId and bookId are required');
    }

    const downloadRecord = {
      user_id: userId,
      book_id: bookId,
      downloaded_at: new Date().toISOString(),
      ip_address: ipAddress,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null
    };
    const { data, error } = await supabase
      .from('book_downloads')
      .insert([downloadRecord])
      .select();

    if (error) {
      return { success: false, error: error.message, data: null };
    }
    return { success: true, data, error: null };
  } catch (error) {
    return { success: false, error: error.message, data: null };
  }
}

export async function getBookDownloadStats(bookId) {
  try {
    if (!bookId) throw new Error('bookId is required');
    const { data, error } = await supabase.rpc(
      'get_book_download_stats',
      { p_book_id: bookId }
    );
    if (error) return null;
    return data && data.length > 0 ? data[0] : null;
  } catch (error) {
    return null;
  }
}

export async function getUserDownloadHistory(userId, options = {}) {
  try {
    const { limit = 50, offset = 0 } = options;
    if (!userId) throw new Error('userId is required');

    let query = supabase
      .from('book_downloads')
      .select('id, book_id, downloaded_at, books(id, title, author, cover_image_url)')
      .eq('user_id', userId)
      .order('downloaded_at', { ascending: false });
    if (limit) query = query.limit(limit);
    if (offset) query = query.range(offset, offset + limit - 1);

    const { data, error } = await query;
    if (error) return [];
    return data || [];
  } catch (error) {
    return [];
  }
}

export async function getBookDownloadAnalytics(bookId) {
  try {
    if (!bookId) throw new Error('bookId is required');
    const { data, error } = await supabase
      .from('book_download_analytics')
      .select('*')
      .eq('book_id', bookId);
    if (error) return null;
    return data && data.length > 0 ? data : null;
  } catch (error) {
    return null;
  }
}

export async function hasUserDownloadedBook(userId, bookId) {
  try {
    if (!userId || !bookId) throw new Error('userId and bookId are required');
    const { data, error } = await supabase
      .from('book_downloads')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('book_id', bookId);
    if (error) return false;
    return (data && data.length > 0) || false;
  } catch (error) {
    return false;
  }
}

export async function getTopDownloadedBooks(options = {}) {
  try {
    const { limit = 10, days = 30 } = options;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const { data, error } = await supabase
      .from('book_download_analytics')
      .select('*')
      .gte('first_download_date', cutoffDate.toISOString())
      .order('total_downloads', { ascending: false })
      .limit(limit);
    if (error) return [];
    return data || [];
  } catch (error) {
    return [];
  }
}

const downloadLimitService = {
  checkDownloadLimit,
  recordDownload,
  getTodayDownloadHistory,
  resetDailyDownloads,
  getTodayDownloadCount,
};

export const bookDownloadService = {
  recordBookDownload,
  getBookDownloadStats,
  getUserDownloadHistory,
  getBookDownloadAnalytics,
  hasUserDownloadedBook,
  getTopDownloadedBooks
};

const downloadService = { ...downloadLimitService, ...bookDownloadService };

export default downloadService;
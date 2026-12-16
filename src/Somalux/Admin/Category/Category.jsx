import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiEdit2, FiFolder, FiGithub, FiSearch, FiTrash2 } from 'react-icons/fi';
import { useAdminUI } from '../AdminUIContext';
import { supabase } from '../../Books/supabaseClient';
import { createCategory, deleteCategory, fetchCategories, readCachedCategories, updateCategory } from '../../Category/categoryApi';
import { syncGitHubBooks } from '../GitHub/githubFolderImportApi';
import { seedDefaultCategories } from '../../Category/seedDefaultCategories';
import './Category.css';

const PAGE_SIZE = 20;
const CATEGORY_COUNT_CACHE_KEY = 'category_book_counts_cache_v1';

const readCachedCounts = () => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(CATEGORY_COUNT_CACHE_KEY) || '{}');
    return parsed?.counts || {};
  } catch {
    return {};
  }
};

const Categories = () => {
  const { confirm, prompt, showToast } = useAdminUI();
  const initialCategoryCache = typeof localStorage !== 'undefined' ? readCachedCategories() : null;
  const [rows, setRows] = useState(initialCategoryCache?.rows || []);
  const [bookCounts, setBookCounts] = useState(readCachedCounts);
  const [loading, setLoading] = useState(!(initialCategoryCache?.rows?.length));
  const [loadError, setLoadError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [adding, setAdding] = useState({ name: '' });
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ name: '' });
  const [saving, setSaving] = useState(false);
  const [syncingGitHub, setSyncingGitHub] = useState(false);
  const [syncProgress, setSyncProgress] = useState(null);
  const [page, setPage] = useState(1);
  const [activeLetter, setActiveLetter] = useState('All');
  const alphabetLetters = useMemo(() => ['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')], []);
  const autoSyncStartedRef = useRef(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError('');
    try {
      const categories = await fetchCategories();
      setRows(categories);

      const counts = {};
      await Promise.all(categories.map(async (category) => {
        const { count, error } = await supabase
          .from('books')
          .select('*', { count: 'exact', head: true })
          .eq('category_id', category.id);
        if (!error) counts[category.id] = count || 0;
      }));
      setBookCounts(counts);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CATEGORY_COUNT_CACHE_KEY, JSON.stringify({ timestamp: Date.now(), counts }));
      }
    } catch (error) {
      setRows((currentRows) => {
        if (!silent || currentRows.length === 0) {
          setLoadError(error?.message || 'Could not load categories. Check database permissions.');
        }
        return currentRows;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const syncFromGitHub = useCallback(async ({ forceRefresh = false } = {}) => {
    setSyncingGitHub(true);
    try {
      const result = await syncGitHubBooks({ forceRefresh, onProgress: setSyncProgress });
      await load(true);
      const issueCount = (result.scanErrors?.length || 0) + (result.failures?.length || 0);
      const message = `GitHub scan complete: ${result.scanned || 0} found, ${result.imported || 0} imported, ${result.alreadyPresent || 0} already present, ${result.skippedTooLarge || 0} over 95 MB, ${result.skippedInvalidPdf || 0} invalid.`;
      const issueDetails = [...(result.scanErrors || []), ...(result.failures || [])]
        .slice(0, 2)
        .map(issue => `${issue.source}: ${issue.error}`)
        .join(' | ');
      showToast({
        type: issueCount ? 'error' : 'success',
        message: issueCount ? `${message} ${issueDetails || `${issueCount} scan or import issues reported.`}` : message
      });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not sync books from GitHub.' });
    } finally {
      setSyncingGitHub(false);
      setSyncProgress(null);
    }
  }, [load, showToast]);

  const syncProgressLabel = syncProgress?.phase === 'Importing books'
    ? `Importing ${syncProgress.processedBooks || 0} / ${syncProgress.candidateBooks || 0} books (${syncProgress.importedBooks || 0} added)`
    : syncProgress?.phase === 'Scanning GitHub repositories'
      ? `Scanning ${syncProgress.scannedRepositories || 0} repositories`
      : syncProgress?.phase || 'Starting GitHub sync';

  useEffect(() => {
    load(true);
  }, [load]);

  const filteredRows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return [...rows]
      .filter((row) => {
        const name = String(row.name || '').trim();
        const matchesSearch = !query || name.toLowerCase().includes(query);
        const matchesLetter = activeLetter === 'All'
          || name.charAt(0).toLocaleUpperCase() === activeLetter;
        return matchesSearch && matchesLetter;
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, {
        sensitivity: 'base',
        numeric: true
      }));
  }, [rows, searchTerm, activeLetter]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, page]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));

  useEffect(() => {
    setPage((currentPage) => Math.min(currentPage, totalPages));
  }, [totalPages]);

  const seedDefaults = async () => {
    setSaving(true);
    try {
      const result = await seedDefaultCategories();
      await load();
      showToast({
        type: 'success',
        message: result.inserted > 0
          ? `Seeded ${result.inserted} default categories.`
          : 'Default categories are already present.'
      });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not seed default categories.' });
    } finally {
      setSaving(false);
    }
  };

  const add = async (categoryName = adding.name) => {
    const name = categoryName.trim();
    if (!name) {
      showToast({ type: 'error', message: 'Category name is required.' });
      return;
    }
    setSaving(true);
    try {
      await createCategory({ name });
      setAdding({ name: '' });
      await load();
      showToast({ type: 'success', message: 'Category created successfully.' });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not create category.' });
    } finally {
      setSaving(false);
    }
  };

  const promptForCategory = async () => {
    const name = await prompt({
      title: 'Add category',
      label: 'Category name',
      confirmLabel: 'Save',
      cancelLabel: 'Cancel',
      inputClassName: 'category-name-prompt-input',
      actionsClassName: 'category-name-prompt-actions'
    });
    if (name?.trim()) await add(name);
  };

  const startEdit = (row) => {
    setEditingId(row.id);
    setDraft({ name: row.name || '' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft({ name: '' });
  };

  const saveEdit = async (id) => {
    const name = draft.name.trim();
    if (!name) {
      showToast({ type: 'error', message: 'Category name is required.' });
      return;
    }
    setSaving(true);
    try {
      await updateCategory(id, { name });
      cancelEdit();
      await load();
      showToast({ type: 'success', message: 'Category updated successfully.' });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not update category.' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    const count = bookCounts[row.id] || 0;
    const confirmed = await confirm({
      title: 'Delete category?',
      message: (
        <>
          Category <strong className="category-delete-name">{row.name}</strong> contains{' '}
          <strong className="category-delete-count">{count} book{count === 1 ? '' : 's'}</strong>.
          {' '}Deleting it will leave those books uncategorized and permanently remove the category.
        </>
      ),
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      await deleteCategory(row.id);
      await load();
      showToast({ type: 'success', message: 'Category deleted successfully.' });
    } catch (error) {
      showToast({ type: 'error', message: error?.message || 'Could not delete category.' });
    }
  };

  useEffect(() => {
    setPage(1);
  }, [searchTerm, activeLetter]);

  return (
    <div className="categories-admin-page">
      <nav className="category-alphabet-row" aria-label="Filter categories alphabetically">
        {alphabetLetters.map((letter) => (
          <button
            key={letter}
            type="button"
            className={`category-letter-button${activeLetter === letter ? ' active' : ''}`}
            aria-pressed={activeLetter === letter}
            onClick={() => setActiveLetter(letter)}
          >
            {letter}
          </button>
        ))}
      </nav>

      <div className="category-toolbar">
        <div className="category-search">
          <FiSearch size={16} />
          <input
            className="category-input"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search categories..."
            aria-label="Search categories"
          />
        </div>
        <div className="category-add category-toolbar-actions">
          <button className="category-button" onClick={() => syncFromGitHub({ forceRefresh: true })} disabled={saving || syncingGitHub}>
            <FiGithub size={15} /> {syncingGitHub ? 'Syncing...' : 'Sync GitHub books'}
          </button>
          <button className="category-button" onClick={seedDefaults} disabled={saving}>
            Seed defaults
          </button>
          <button className="category-button category-button--primary" onClick={promptForCategory} disabled={saving}>
            Add category
          </button>
        </div>
        {syncingGitHub && <span className="category-sync-progress" role="status">{syncProgressLabel}</span>}
      </div>

      {loadError && (
        <div className="category-load-error">
          <strong>Categories could not be loaded.</strong>
          <div className="category-load-error__message">{loadError}</div>
          <button className="category-button" onClick={load}>Retry</button>
        </div>
      )}

      <div className="category-table-wrap">
        <table className="category-table">
          <thead>
            <tr><th>#</th><th>Category</th><th className="category-centered-cell">Books</th><th className="category-centered-cell">Actions</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="category-table-message" colSpan={4}>Loading categories...</td></tr>
            ) : filteredRows.length === 0 ? (
              <tr><td className="category-table-message" colSpan={4}>{searchTerm ? 'No matching categories.' : 'No categories created yet.'}</td></tr>
            ) : paginatedRows.map((row, idx) => (
              <tr key={row.id}>
                <td className="category-row-number">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                <td>
                  {editingId === row.id ? <input className="category-input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /> : <span className="category-name-cell"><FiFolder className="category-name-icon" />{row.name}</span>}
                </td>
                <td className="category-book-count">{bookCounts[row.id] || 0}</td>
                <td>
                  <div className="category-actions category-row-actions">
                    {editingId === row.id ? <>
                      <button className="category-button category-button--primary" onClick={() => saveEdit(row.id)} disabled={saving}>Save</button>
                      <button className="category-button" onClick={cancelEdit} disabled={saving}>Cancel</button>
                    </> : <>
                      <button className="category-button category-icon-button" onClick={() => startEdit(row)} title="Edit category" aria-label={`Edit ${row.name}`}><FiEdit2 size={16} /></button>
                      <button className="category-button category-icon-button" onClick={() => remove(row)} title="Delete category" aria-label={`Delete ${row.name}`}><FiTrash2 className="category-delete-icon" size={16} /></button>
                    </>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="category-actions category-pagination">
          <button className="category-button" disabled={page <= 1} onClick={() => setPage(currentPage => Math.max(1, currentPage - 1))}>Prev</button>
          <span className="category-pagination-label">Page {page} of {totalPages}</span>
          <button className="category-button" disabled={page >= totalPages} onClick={() => setPage(currentPage => Math.min(totalPages, currentPage + 1))}>Next</button>
        </div>
      )}
    </div>
  );
};

export default Categories;
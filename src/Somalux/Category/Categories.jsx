import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiEdit2, FiFolder, FiGithub, FiSearch, FiTrash2 } from 'react-icons/fi';
import { useAdminUI } from '../Admin/AdminUIContext';
import { supabase } from '../Books/supabaseClient';
import { createCategory, deleteCategory, fetchCategories, updateCategory } from './categoryApi';
import { syncGitHubBooks } from '../Admin/githubFolderImportApi';
import { seedDefaultCategories } from './seedDefaultCategories';

const PAGE_SIZE = 20;

const Categories = () => {
  const { confirm, prompt, showToast } = useAdminUI();
  const [rows, setRows] = useState([]);
  const [bookCounts, setBookCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [adding, setAdding] = useState({ name: '' });
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ name: '' });
  const [saving, setSaving] = useState(false);
  const [syncingGitHub, setSyncingGitHub] = useState(false);
  const [syncProgress, setSyncProgress] = useState(null);
  const [page, setPage] = useState(1);
  const autoSyncStartedRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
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
    } catch (error) {
      setLoadError(error?.message || 'Could not load categories. Check database permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  const syncFromGitHub = useCallback(async ({ forceRefresh = false } = {}) => {
    setSyncingGitHub(true);
    try {
      const result = await syncGitHubBooks({ forceRefresh, onProgress: setSyncProgress });
      await load();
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
    load();
    if (autoSyncStartedRef.current) return;
    autoSyncStartedRef.current = true;
    syncFromGitHub();
  }, [load, syncFromGitHub]);

  const filteredRows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(row =>
      row.name?.toLowerCase().includes(query)
    );
  }, [rows, searchTerm]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, page]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  useEffect(() => {
    setPage(currentPage => Math.min(currentPage, totalPages));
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
      message: count > 0
        ? `${count} book${count === 1 ? '' : 's'} use this category. Deleting it will leave those books uncategorized.`
        : 'This will permanently remove the category.',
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

  return (
    <div className="panel">
      <div className="category-toolbar">
        <div className="category-search">
          <FiSearch size={16} />
          <input
            className="input"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search categories..."
            aria-label="Search categories"
          />
        </div>
        <div className="category-add" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => syncFromGitHub({ forceRefresh: true })} disabled={saving || syncingGitHub}>
            <FiGithub size={15} /> {syncingGitHub ? 'Syncing...' : 'Sync GitHub books'}
          </button>
          <button className="btn" onClick={seedDefaults} disabled={saving}>
            Seed defaults
          </button>
          <button className="btn primary" onClick={promptForCategory} disabled={saving}>
            Add category
          </button>
        </div>
        {syncingGitHub && <span role="status" style={{ flexBasis: '100%', color: '#8696a0', fontSize: 12 }}>{syncProgressLabel}</span>}
      </div>

      {loadError && (
        <div style={{ padding: '1rem', marginBottom: '1rem', border: '1px solid #ef4444', borderRadius: 8, color: '#fecaca' }}>
          <strong>Categories could not be loaded.</strong>
          <div style={{ margin: '0.35rem 0 0.75rem' }}>{loadError}</div>
          <button className="btn" onClick={load}>Retry</button>
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table className="table categories-table numbered-table">
          <thead>
            <tr><th>#</th><th>Category</th><th style={{ textAlign: 'center' }}>Books</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} style={{ textAlign: 'center', padding: '2rem', color: '#8696a0' }}>Loading categories...</td></tr>
            ) : filteredRows.length === 0 ? (
              <tr><td colSpan={4} style={{ textAlign: 'center', padding: '2rem', color: '#8696a0' }}>{searchTerm ? 'No matching categories.' : 'No categories created yet.'}</td></tr>
            ) : paginatedRows.map((row, idx) => (
              <tr key={row.id}>
                <td className="admin-row-number">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                <td>
                  {editingId === row.id ? <input className="input" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /> : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#e9edef', fontWeight: 600 }}><FiFolder color="#00a884" />{row.name}</span>}
                </td>
                <td style={{ textAlign: 'center', color: '#00a884' }}>{bookCounts[row.id] || 0}</td>
                <td>
                  <div className="actions" style={{ justifyContent: 'flex-end' }}>
                    {editingId === row.id ? <>
                      <button className="btn primary" onClick={() => saveEdit(row.id)} disabled={saving}>Save</button>
                      <button className="btn" onClick={cancelEdit} disabled={saving}>Cancel</button>
                    </> : <>
                      <button className="btn" onClick={() => startEdit(row)} title="Edit category" aria-label={`Edit ${row.name}`}><FiEdit2 size={16} /></button>
                      <button className="btn" onClick={() => remove(row)} title="Delete category" aria-label={`Delete ${row.name}`}><FiTrash2 size={16} color="#ef4444" /></button>
                    </>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="actions" style={{ marginTop: 10, justifyContent: 'space-between' }}>
          <button className="btn" disabled={page <= 1} onClick={() => setPage(currentPage => Math.max(1, currentPage - 1))}>Prev</button>
          <span className="users-pagination-label" style={{ color: '#cfd8dc' }}>Page {page} of {totalPages} ({filteredRows.length} categories)</span>
          <button className="btn" disabled={page >= totalPages} onClick={() => setPage(currentPage => Math.min(totalPages, currentPage + 1))}>Next</button>
        </div>
      )}

    </div>
  );
};

export default Categories;

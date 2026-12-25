import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiCheck, FiChevronLeft, FiChevronRight, FiEdit2, FiExternalLink, FiFolder, FiImage, FiPlay, FiRefreshCw, FiSearch, FiSkipForward, FiTrash2, FiUpload, FiX } from 'react-icons/fi';
import { fetchCategories } from '../../Category/categoryApi';
import { isSyntheticCategoryId } from '../../Category/defaultBookCategories';
import { indexedDBCache } from '../../../utils/indexedDBCache';
import { cancelBookCoverGeneration, deleteBookCover, fetchBookCoverFiles, fetchBookCoverGenerationStatus, manageBookCover, migrateLegacyBookCovers, skipCurrentBookCoverGeneration, startBookCoverGeneration } from '../api';
import { useAdminUI } from '../Context/AdminUIContext';

const getSector = file => {
  const parts = file.path.split('/');
  return parts.length > 2 ? parts[1] : 'Uncategorized';
};

const getCoverTitle = file => file.displayName || file.path.split('/').pop().replace(/\.[^.]+$/, '');
const ALPHABET_LETTERS = ['All', '#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const PAGE_SIZE = 25;
const coverTitleCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const getCoverCacheKey = file => `admin-cover:${file.path}:${file.size}`;

const CachedCoverImage = ({ file, alt = '' }) => {
  const [imageUrl, setImageUrl] = useState('');
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    const loadImage = async () => {
      try {
        const cacheKey = getCoverCacheKey(file);
        let blob = await indexedDBCache.loadCover(cacheKey);
        if (!blob) {
          const response = await fetch(file.url, { cache: 'force-cache' });
          if (!response.ok) throw new Error('Could not load cover image');
          blob = await response.blob();
          await indexedDBCache.saveCover(cacheKey, blob, 720);
        }

        objectUrl = URL.createObjectURL(blob);
        if (!active) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        setImageUrl(objectUrl);
      } catch {
        if (active) setImageFailed(true);
      }
    };

    setImageUrl('');
    setImageFailed(false);
    loadImage();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.path, file.size, file.url]);

  if (imageUrl) return <img src={imageUrl} alt={alt} loading="lazy" />;
  return (
    <span className="book-covers__preview-placeholder" aria-hidden="true">
      {imageFailed ? <FiImage /> : <span className="book-covers__preview-loading" />}
    </span>
  );
};

const BookCovers = () => {
  const { confirm } = useAdminUI();
  const [files, setFiles] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sectorCounts, setSectorCounts] = useState({});
  const [bookCounts, setBookCounts] = useState({});
  const [totalFiles, setTotalFiles] = useState(0);
  const [repositoryUrl, setRepositoryUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [migrating, setMigrating] = useState(false);
  const [generationJob, setGenerationJob] = useState(null);
  const [generationStarting, setGenerationStarting] = useState(false);
  const [generationSector, setGenerationSector] = useState('');
  const [skippingCurrent, setSkippingCurrent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingPath, setDeletingPath] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [sectorSearch, setSectorSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeLetter, setActiveLetter] = useState('All');
  const [selectedSector, setSelectedSector] = useState('All sectors');
  const [page, setPage] = useState(1);
  const [editingFile, setEditingFile] = useState(null);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [coverTitle, setCoverTitle] = useState('');
  const [sectorName, setSectorName] = useState('');
  const [replacementFile, setReplacementFile] = useState(null);
  const searchInputRef = useRef(null);
  const cancelDeleteRef = useRef(null);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (deleteCandidate) cancelDeleteRef.current?.focus();
  }, [deleteCandidate]);

  const loadCovers = useCallback(async (sectorName = 'All sectors') => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchBookCoverFiles(sectorName);
      setFiles(result.files || []);
      if (sectorName === 'All sectors' || Object.keys(result.sectorCounts || {}).length) {
        setSectorCounts(result.sectorCounts || {});
        setBookCounts(result.bookCounts || {});
        setTotalFiles(result.totalFiles ?? result.files?.length ?? 0);
      }
      setRepositoryUrl(result.repositoryUrl || '');
      setPage(1);
    } catch (loadError) {
      setError(loadError.message || 'Could not load book covers');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshGenerationJob = useCallback(async () => {
    const job = await fetchBookCoverGenerationStatus();
    setGenerationJob(job);
    if (['completed', 'cancelled', 'failed'].includes(job.status)) {
      await loadCovers(selectedSector);
      if (job.status === 'completed') {
        setNotice(`Generation finished: ${job.generated} covers saved, ${job.skipped || 0} skipped, ${job.failed} failed.`);
      } else if (job.status === 'cancelled') {
        setNotice(`Generation stopped after ${job.processed} of ${job.total} books; ${job.generated} covers saved, ${job.skipped || 0} skipped.`);
      } else if (job.status === 'failed') {
        setError(job.failures?.[0]?.error || 'Cover generation could not complete.');
      }
      if (job.failed && job.failures?.length) {
        const firstFailure = job.failures[0];
        setError(`${job.failed} covers failed. First: ${firstFailure.sector || ''} ${firstFailure.title || ''}: ${firstFailure.error}`);
      }
    }
    return job;
  }, [loadCovers, selectedSector]);

  useEffect(() => {
    loadCovers('All sectors');
    fetchCategories().then(setCategories).catch(() => setCategories([]));
  }, [loadCovers]);

  useEffect(() => {
    refreshGenerationJob().catch(() => {
      setGenerationJob(previous => previous?.status === 'idle' ? previous : null);
    });
  }, [refreshGenerationJob]);

  useEffect(() => {
    if (!['preparing', 'running'].includes(generationJob?.status)) return undefined;
    const intervalId = window.setInterval(() => {
      refreshGenerationJob().catch(() => {});
    }, 2000);
    return () => window.clearInterval(intervalId);
  }, [generationJob?.status, refreshGenerationJob]);

  const sectors = useMemo(() => [...new Set([
    ...categories.map(category => category.name),
    ...(sectorCounts.Uncategorized ? ['Uncategorized'] : []),
  ])].sort((a, b) => coverTitleCollator.compare(a, b)), [categories, sectorCounts]);
  const generationSectors = useMemo(() => [...new Set([
    ...categories.filter(category => !isSyntheticCategoryId(category.id)).map(category => category.name),
    'Uncategorized',
  ])]
    .filter(sector => {
      const bookCount = bookCounts[sector] || 0;
      const coverCount = sectorCounts[sector] || 0;
      return !(bookCount > 0 && coverCount === bookCount);
    })
    .sort((a, b) => coverTitleCollator.compare(a, b)), [bookCounts, categories, sectorCounts]);

  useEffect(() => {
    if (generationSector && !generationSectors.includes(generationSector)) {
      setGenerationSector('');
    }
  }, [generationSector, generationSectors]);

  const visibleSectors = useMemo(() => {
    const query = sectorSearch.trim().toLowerCase();
    return sectors.filter(sector => {
      const matchesLetter = activeLetter === 'All'
        || (activeLetter === '#' ? !/^[a-z]/i.test(sector.trim()) : sector.trim().toUpperCase().startsWith(activeLetter));
      return matchesLetter && (!query || sector.toLowerCase().includes(query));
    });
  }, [activeLetter, sectors, sectorSearch]);
  const visibleFiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    return files.filter(file => {
      const matchesSearch = !query || `${file.path} ${getSector(file)}`.toLowerCase().includes(query);
      return matchesSearch;
    }).sort((first, second) => (
      coverTitleCollator.compare(getSector(first), getSector(second))
      || coverTitleCollator.compare(getCoverTitle(first), getCoverTitle(second))
      || first.path.localeCompare(second.path)
    ));
  }, [files, search]);
  const totalPages = Math.max(1, Math.ceil(visibleFiles.length / PAGE_SIZE));
  const totalBooks = Object.values(bookCounts).reduce((total, count) => total + count, 0);
  const pageFiles = visibleFiles.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const columnBreak = Math.ceil(pageFiles.length / 2);
  const coverColumns = [pageFiles.slice(0, columnBreak), pageFiles.slice(columnBreak)];

  const openEditor = file => {
    setEditingFile(file);
    setCoverTitle(getCoverTitle(file));
    setSectorName(getSector(file));
    setReplacementFile(null);
    setError('');
  };

  const closeEditor = () => {
    if (saving) return;
    setEditingFile(null);
    setReplacementFile(null);
  };

  const handleDelete = file => {
    setError('');
    setDeleteCandidate(file);
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;
    const file = deleteCandidate;
    setDeletingPath(file.path);
    setError('');
    setNotice('');
    try {
      const result = await deleteBookCover(file.path);
      await indexedDBCache.removeCover(getCoverCacheKey(file));
      setNotice(`Deleted cover. ${result.booksCleared} linked book${result.booksCleared === 1 ? '' : 's'} cleared.`);
      setDeleteCandidate(null);
      await loadCovers(selectedSector);
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete cover');
    } finally {
      setDeletingPath('');
    }
  };

  const handleSave = async event => {
    event.preventDefault();
    if (!editingFile || !coverTitle.trim() || !sectorName.trim()) return;

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await manageBookCover({
        sourcePath: editingFile.path,
        coverTitle: coverTitle.trim(),
        sectorName: sectorName.trim(),
        replacementFile,
      });
      await indexedDBCache.removeCover(getCoverCacheKey(editingFile));
      setNotice(result.unchanged
        ? 'This cover is already saved with that name and sector.'
        : `Cover saved. ${result.booksUpdated} linked book${result.booksUpdated === 1 ? '' : 's'} updated.`);
      if (result.oldFileRetained) setNotice(previous => `${previous} The old repository file could not be removed.`);
      setEditingFile(null);
      setReplacementFile(null);
      await loadCovers(selectedSector);
    } catch (saveError) {
      setError(saveError.message || 'Could not update this cover');
    } finally {
      setSaving(false);
    }
  };

  const handleMigration = async () => {
    if (!window.confirm('Organize existing covers and create lightweight thumbnails for the library?')) return;

    setMigrating(true);
    setNotice('');
    setError('');
    try {
      const result = await migrateLegacyBookCovers();
      setNotice(`Organized ${result.migrated} covers and generated ${result.thumbnailsGenerated || 0} thumbnails; removed ${result.removed || 0} unlinked files; ${result.skipped} already had the right path.`);
      if (result.failures?.length) {
        setError(`${result.failures.length} covers could not be moved: ${result.failures.map(item => `${item.title}: ${item.error}`).join('; ')}`);
      }
      await loadCovers(selectedSector);
    } catch (migrationError) {
      setError(migrationError.message || 'Could not organize existing covers');
    } finally {
      setMigrating(false);
    }
  };

  const handleGenerateCovers = async () => {
    if (!generationSector) return;
    const confirmed = await confirm({
      title: 'Generate book covers',
      message: `Generate and store missing book covers for ${generationSector} only?`,
      confirmLabel: 'Generate covers',
      cancelLabel: 'Cancel',
    });
    if (!confirmed) return;

    setGenerationStarting(true);
    setNotice('');
    setError('');
    try {
      const job = await startBookCoverGeneration(generationSector);
      setGenerationJob(job);
      if (job.status === 'completed') {
        const scan = job.candidateScan;
        setNotice(scan
          ? `No missing covers in ${generationSector}: ${scan.alreadyInGitHub} already in GitHub, ${scan.skipped} explicitly skipped, ${scan.withoutPdf} without a PDF.`
          : `No missing book covers need generation in ${generationSector}.`);
        await loadCovers(selectedSector);
      }
    } catch (generationError) {
      setError(generationError.message || 'Could not start cover generation');
      refreshGenerationJob().catch(() => {});
    } finally {
      setGenerationStarting(false);
    }
  };

  const handleCancelGeneration = async () => {
    try {
      const job = await cancelBookCoverGeneration();
      setGenerationJob(job);
      setNotice('Cancellation requested. The current cover will finish before the job stops.');
    } catch (cancelError) {
      setError(cancelError.message || 'Could not cancel cover generation');
    }
  };

  const handleSkipCurrent = async () => {
    setSkippingCurrent(true);
    setError('');
    try {
      const job = await skipCurrentBookCoverGeneration();
      setGenerationJob(job);
      setNotice(`Marked "${job.currentBook || 'Current book'}" to skip. It will stay skipped in future generation runs.`);
    } catch (skipError) {
      setError(skipError.message || 'Could not skip this book');
    } finally {
      setSkippingCurrent(false);
    }
  };

  const generationActive = ['preparing', 'running'].includes(generationJob?.status);

  return (
    <section className="book-covers">
      <header className="book-covers__header">
        <div>
          <h2>Book covers <span>{totalFiles} images across {sectors.length} sectors</span></h2>
        </div>
        <div className="book-covers__toolbar">
          <div className={`books-search-field${searchOpen ? ' is-open' : ''}`}>
            <button
              type="button"
              className="books-search-toggle"
              aria-label={searchOpen ? 'Close cover search' : 'Open cover search'}
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen(open => !open)}
            >
              <FiSearch aria-hidden="true" />
            </button>
            {searchOpen && (
              <input
                ref={searchInputRef}
                type="search"
                enterKeyHint="search"
                placeholder="Search covers..."
                value={search}
                onChange={event => { setSearch(event.target.value); setPage(1); }}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                  if (event.key === 'Escape') setSearchOpen(false);
                }}
                className="input books-search-input"
              />
            )}
          </div>
        </div>
        <div className="book-covers__actions">
          <div className="book-covers__action-group" role="group" aria-label="Cover generation actions">
            <label className="book-covers__generation-sector-picker">
              <span>Sector</span>
              <select value={generationSector} onChange={event => setGenerationSector(event.target.value)} disabled={generationActive || generationStarting} aria-label="Sector to generate covers for">
                <option value="">Choose sector…</option>
                {generationSectors.map(sector => {
                  const coverCount = sectorCounts[sector] || 0;
                  const bookCount = bookCounts[sector] || 0;
                  const complete = bookCount > 0 && coverCount === bookCount;
                  const incomplete = coverCount > 0 && !complete;
                  const marker = complete ? '✓ ' : incomplete ? '● ' : '';
                  const color = complete ? '#80e0bd' : incomplete ? '#f0cb78' : undefined;
                  return (
                    <option key={sector} value={sector} style={color ? { color } : undefined}>
                      {marker}{sector} ({coverCount}/{bookCount})
                    </option>
                  );
                })}
              </select>
            </label>
            <button type="button" className="book-covers__action book-covers__action--primary" onClick={handleGenerateCovers} disabled={loading || migrating || saving || generationStarting || generationActive || !generationSector}>
              <FiPlay aria-hidden="true" /> {generationStarting ? 'Starting…' : 'Generate covers'}
            </button>
            {generationActive && (
              <button type="button" className="book-covers__action book-covers__action--danger" onClick={handleCancelGeneration} disabled={generationJob.cancelRequested}>
                <FiX aria-hidden="true" /> {generationJob.cancelRequested ? 'Stopping…' : 'Stop'}
              </button>
            )}
            {generationActive && (
              <button type="button" className="book-covers__action book-covers__action--skip" onClick={handleSkipCurrent} disabled={skippingCurrent || generationJob.currentBookId == null || generationJob.currentBookStage !== 'Extracting'} title="Skip this book in this and future generation runs">
                <FiSkipForward aria-hidden="true" /> {skippingCurrent ? 'Skipping…' : 'Skip current'}
              </button>
            )}
          </div>
          <div className="book-covers__action-group book-covers__action-group--maintenance" role="group" aria-label="Cover repository actions">
            <button type="button" className="book-covers__action book-covers__action--secondary" onClick={handleMigration} disabled={migrating || loading}>
              <FiFolder aria-hidden="true" /> {migrating ? 'Organizing…' : 'Organize covers'}
            </button>
            <button type="button" className="book-covers__icon-action" onClick={loadCovers} disabled={loading} title="Refresh covers" aria-label="Refresh covers">
              <FiRefreshCw aria-hidden="true" />
            </button>
            {repositoryUrl && (
              <a className="book-covers__icon-action" href={repositoryUrl} target="_blank" rel="noreferrer" title="Open cover repository" aria-label="Open cover repository">
                <FiExternalLink aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </header>

      {notice && <p className="book-covers__notice" role="status">{notice}</p>}
      {error && !editingFile && <p className="book-covers__error" role="alert">{error}</p>}
      {generationActive && (
        <div className="book-covers__generation" role="status">
          <div className="book-covers__generation-summary">
            <strong>
              Generating:
              {generationJob.currentSector && <b className="book-covers__generation-sector"> {generationJob.currentSector}</b>}
            </strong>
            <span>{generationJob.processed}/{generationJob.total} books · {generationJob.generated} saved · {generationJob.skipped || 0} skipped · {generationJob.failed} failed · {generationJob.total ? Math.min(100, Math.max(0, Math.round((generationJob.processed / generationJob.total) * 100))) : 0}%</span>
          </div>
          {generationJob.currentBook && (
            <p title={generationJob.currentBook}>
              <span>Current book:</span> {generationJob.currentBook}
              {generationJob.currentBookStage && <b> · {generationJob.currentBookStage} {generationJob.currentBookProgress}%</b>}
            </p>
          )}
          <div
            className="book-covers__generation-progress"
            role="progressbar"
            aria-label="Cover generation progress"
            aria-valuemin="0"
            aria-valuemax={Math.max(generationJob.total, 1)}
            aria-valuenow={generationJob.processed}
          >
            <span style={{ width: `${generationJob.total ? Math.min(100, Math.max(0, (generationJob.processed / generationJob.total) * 100)) : 0}%` }} />
          </div>
        </div>
      )}

      <div className="panel book-covers__workspace">
        <aside className="book-covers__sector-panel" aria-label="Sector List">
          <header className="book-covers__sector-header">
            <h3>Sector List</h3>
            <label className="book-covers__sector-search">
              <FiSearch aria-hidden="true" />
              <input
                type="search"
                value={sectorSearch}
                onChange={event => setSectorSearch(event.target.value)}
                placeholder="Find a sector"
                aria-label="Search sectors"
              />
            </label>
          </header>
          <nav className="admin-alphabet-row book-covers__sector-alphabet" aria-label="Filter sectors by letter">
            {ALPHABET_LETTERS.map(letter => (
              <button
                key={letter}
                type="button"
                className={`admin-letter-button${activeLetter === letter ? ' active' : ''}`}
                aria-pressed={activeLetter === letter}
                onClick={() => {
                  setActiveLetter(letter);
                  setSelectedSector('All sectors');
                  setPage(1);
                  loadCovers('All sectors');
                }}
              >
                {letter}
              </button>
            ))}
          </nav>
          <div className="book-covers__sector-list" role="group" aria-label="Choose a sector">
            <button
              type="button"
              className={`book-covers__sector-option${selectedSector === 'All sectors' ? ' is-selected' : ''}`}
              aria-pressed={selectedSector === 'All sectors'}
              onClick={() => { setSelectedSector('All sectors'); setPage(1); loadCovers('All sectors'); }}
            >
              <span className="book-covers__sector-count-wrap">
                <span className="book-covers__sector-count">{totalFiles}/{totalBooks}</span>
              </span>
              <span className="book-covers__sector-name">All sectors</span>
            </button>
            {visibleSectors.map(sector => {
              const coverCount = sectorCounts[sector] || 0;
              const bookCount = bookCounts[sector] || 0;
              const complete = bookCount > 0 && coverCount === bookCount;
              const empty = coverCount === 0;
              const incomplete = coverCount > 0 && !complete;
              return (
                <button
                  type="button"
                  className={`book-covers__sector-option${selectedSector === sector ? ' is-selected' : ''}`}
                  key={sector}
                  aria-pressed={selectedSector === sector}
                  onClick={() => { setSelectedSector(sector); setPage(1); loadCovers(sector); }}
                >
                  <span className="book-covers__sector-count-wrap">
                    {complete && <FiCheck className="book-covers__sector-complete" aria-label="All covers complete" />}
                    <span className={`book-covers__sector-count${complete ? ' book-covers__sector-count--complete' : ''}${incomplete ? ' book-covers__sector-count--incomplete' : ''}${empty ? ' book-covers__sector-count--empty' : ''}`}>
                      {coverCount}/{bookCount}
                    </span>
                  </span>
                  <span className="book-covers__sector-name" title={sector}>{sector}</span>
                </button>
              );
            })}
            {!visibleSectors.length && <p className="book-covers__state">No sectors match this filter.</p>}
          </div>
        </aside>

        <section className="book-covers__list-panel" aria-label={`${selectedSector} covers`}>
          <header className="book-covers__list-header">
            <h3>{selectedSector === 'All sectors' ? 'All covers' : selectedSector}</h3>
            <span>{visibleFiles.length} cover{visibleFiles.length === 1 ? '' : 's'}</span>
          </header>
          {loading && <p className="book-covers__state">Loading covers…</p>}
          {!loading && totalFiles === 0 && !error && (
            <div className="book-covers__empty">
              <FiImage aria-hidden="true" />
              <p>No cover images are stored in the repository yet.</p>
            </div>
          )}
          {!loading && totalFiles > 0 && visibleFiles.length === 0 && (
            <p className="book-covers__state">
              {selectedSector === 'All sectors' ? 'No covers match this search.' : `No covers are stored in ${selectedSector} yet.`}
            </p>
          )}
          {!loading && pageFiles.length > 0 && (
            <div className="book-covers__tables">
              {coverColumns.map((columnFiles, columnIndex) => columnFiles.length > 0 && (
                <div className="book-covers__table-wrap" key={columnIndex}>
                  <table className="table books-management-table book-covers__table">
                    <thead>
                      <tr>
                        <th scope="col">Cover</th>
                        <th scope="col">Filename</th>
                        <th scope="col">Sector</th>
                        <th scope="col">Size</th>
                        <th scope="col"><span className="book-covers__sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {columnFiles.map(file => (
                        <tr key={file.path}>
                          <td>
                            <a className="book-covers__row-preview" href={file.url} target="_blank" rel="noreferrer" aria-label={`Open ${file.path}`}>
                              <CachedCoverImage file={file} />
                            </a>
                          </td>
                          <td className="book-covers__row-name" title={file.path}>{getCoverTitle(file)}</td>
                          <td><span className="book-covers__sector-label">{getSector(file)}</span></td>
                          <td className="book-covers__row-size">{(file.size / 1024).toFixed(1)} KB</td>
                          <td>
                            <div className="book-covers__row-actions">
                              <button type="button" className="book-covers__row-edit" onClick={() => openEditor(file)} title={`Edit or replace ${getCoverTitle(file)}`} aria-label={`Edit or replace ${getCoverTitle(file)}`}>
                                <FiEdit2 aria-hidden="true" />
                              </button>
                              <button type="button" className="book-covers__row-delete" onClick={() => handleDelete(file)} disabled={deletingPath === file.path} title={`Delete ${getCoverTitle(file)} from the system and GitHub`} aria-label={`Delete ${getCoverTitle(file)} from the system and GitHub`}>
                                <FiTrash2 aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
          {!loading && visibleFiles.length > 0 && (
            <nav className="book-covers__pagination" aria-label="Book cover pages">
              <button type="button" disabled={page <= 1} onClick={() => setPage(current => Math.max(1, current - 1))} aria-label="Previous page">
                <FiChevronLeft aria-hidden="true" />
              </button>
              <span>Page {page} of {totalPages} <span aria-hidden="true">·</span> {visibleFiles.length} covers</span>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage(current => Math.min(totalPages, current + 1))} aria-label="Next page">
                <FiChevronRight aria-hidden="true" />
              </button>
            </nav>
          )}
        </section>
      </div>

      {editingFile && (
        <div className="book-covers__overlay" onMouseDown={event => event.target === event.currentTarget && closeEditor()}>
          <form className="book-covers__dialog" onSubmit={handleSave} role="dialog" aria-modal="true" aria-labelledby="cover-editor-title">
            <header className="book-covers__dialog-header">
              <div>
                <p className="book-covers__eyebrow">COVER DETAILS</p>
                <h3 id="cover-editor-title">Edit cover</h3>
              </div>
              <button type="button" className="book-covers__icon-action" onClick={closeEditor} disabled={saving} title="Close editor" aria-label="Close editor">
                <FiX aria-hidden="true" />
              </button>
            </header>
            <div className="book-covers__editor-preview">
              <CachedCoverImage file={editingFile} alt={`${getCoverTitle(editingFile)} current cover`} />
              <div>
                <span>Current file</span>
                <strong title={editingFile.path}>{getCoverTitle(editingFile)}</strong>
              </div>
            </div>
            <label className="book-covers__field">
              <span>Cover filename</span>
              <input value={coverTitle} onChange={event => setCoverTitle(event.target.value)} required maxLength={180} />
            </label>
            <label className="book-covers__field">
              <span>Sector</span>
              <select value={sectorName} onChange={event => setSectorName(event.target.value)} required>
                {sectors.map(sector => <option key={sector} value={sector}>{sector}</option>)}
              </select>
            </label>
            <label className="book-covers__field">
              <span>Replace image <small>Optional · JPG, PNG, WebP, GIF · max 10 MB</small></span>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={event => setReplacementFile(event.target.files?.[0] || null)} />
            </label>
            {replacementFile && <p className="book-covers__file-selected"><FiUpload aria-hidden="true" /> {replacementFile.name}</p>}
            {error && <p className="book-covers__error" role="alert">{error}</p>}
            <footer className="book-covers__dialog-actions">
              <button type="button" className="book-covers__action" onClick={closeEditor} disabled={saving}>Cancel</button>
              <button type="submit" className="book-covers__save" disabled={saving || !coverTitle.trim() || !sectorName.trim()}>
                <FiCheck aria-hidden="true" /> {saving ? 'Saving…' : 'Save cover'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {deleteCandidate && (
        <div
          className="book-covers__overlay"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !deletingPath) setDeleteCandidate(null);
          }}
        >
          <section className="book-covers__dialog book-covers__delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-cover-title" aria-describedby="delete-cover-description">
            <header className="book-covers__dialog-header">
              <div>
                <p className="book-covers__delete-eyebrow">DELETE COVER</p>
                <h3 id="delete-cover-title">Remove this cover?</h3>
              </div>
              <button type="button" className="book-covers__icon-action" onClick={() => setDeleteCandidate(null)} disabled={Boolean(deletingPath)} title="Close confirmation" aria-label="Close confirmation">
                <FiX aria-hidden="true" />
              </button>
            </header>
            <div className="book-covers__editor-preview">
              <CachedCoverImage file={deleteCandidate} alt={`${getCoverTitle(deleteCandidate)} cover preview`} />
              <div>
                <span>{getSector(deleteCandidate)}</span>
                <strong>{getCoverTitle(deleteCandidate)}</strong>
              </div>
            </div>
            <p className="book-covers__delete-description" id="delete-cover-description">
              This permanently removes the image from GitHub and clears its cover link from any books using it.
            </p>
            {error && <p className="book-covers__error" role="alert">{error}</p>}
            <footer className="book-covers__dialog-actions">
              <button ref={cancelDeleteRef} type="button" className="book-covers__action" onClick={() => setDeleteCandidate(null)} disabled={Boolean(deletingPath)}>
                Keep cover
              </button>
              <button type="button" className="book-covers__delete-confirm" onClick={handleConfirmDelete} disabled={Boolean(deletingPath)}>
                <FiTrash2 aria-hidden="true" /> {deletingPath ? 'Deleting…' : 'Delete permanently'}
              </button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
};

export default BookCovers;
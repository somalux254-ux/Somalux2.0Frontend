import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FiBookOpen, FiFileText, FiFolder, FiUpload, FiX, FiCheckCircle, FiRefreshCw, FiPlus } from 'react-icons/fi';
import { createUniversitySubmission, fetchUniversities } from '../Universities/campusApi';
import { clearPastPapersCache } from '../../PastPapers/pastPapersApi';
import {
  cancelFolderImport,
  createFolderImportSession,
  finalizeFolderImport,
  getFolderImportAccounts,
  getFolderImportSession,
  registerExistingPastPaperRepository,
  updateFolderImportSession,
  uploadFolderImportFile,
} from './githubFolderImportApi';
import './GitHubFolderImport.css';

const MAX_FILE_BYTES = 95 * 1024 * 1024;
const MAX_FOLDER_BYTES = 10 * 1024 * 1024 * 1024;
const POLL_DELAY_MS = 2500;
const FOLDERS_PER_PAGE = 20;
const IMPORT_STEPS = ['Preparing', 'Uploading files', 'Creating repository'];

function makeRepoName(value) {
  const slug = value.replace(/_/g, '-').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  const firstLetterIndex = slug.search(/[a-z]/i);
  if (firstLetterIndex < 0) return slug;
  return `${slug.slice(0, firstLetterIndex)}${slug[firstLetterIndex].toUpperCase()}${slug.slice(firstLetterIndex + 1)}`;
}

function relativePathFor(file) {
  const parts = (file.webkitRelativePath || file.name).replace(/\\/g, '/').split('/');
  return parts.join('/');
}

function formatBytes(bytes) {
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function wait(ms) {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

function ownerForDestination(accounts, destination, defaultOwner) {
  const purpose = destination === 'pastpapers' ? 'Past Papers' : 'Books';
  const fallbackOwner = destination === 'pastpapers' ? 'PaltechSomalux' : 'somalux254-ux';
  const account = accounts.find(item => item.purpose === purpose)
    || accounts.find(item => item.owner.toLowerCase() === fallbackOwner.toLowerCase());
  return account?.owner || (destination === 'books' ? defaultOwner || fallbackOwner : fallbackOwner);
}

const GitHubFolderImport = () => {
  const inputRef = useRef(null);
  const uploadedPathsRef = useRef(new Set());
  const [files, setFiles] = useState([]);
  const [folderName, setFolderName] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState('');
  const [accountsRefreshKey, setAccountsRefreshKey] = useState(0);
    const [universities, setUniversities] = useState([]);
    const [universitiesLoading, setUniversitiesLoading] = useState(false);
    const [universitiesError, setUniversitiesError] = useState('');
    const [selectedUniversityId, setSelectedUniversityId] = useState('');
    const [showAddUniversity, setShowAddUniversity] = useState(false);
    const [newUniversityName, setNewUniversityName] = useState('');
    const [savingUniversity, setSavingUniversity] = useState(false);
    const [existingRepoName, setExistingRepoName] = useState('');
    const [existingRepoOwner, setExistingRepoOwner] = useState('');
    const [registeringExistingRepo, setRegisteringExistingRepo] = useState(false);
    const [existingRepoMessage, setExistingRepoMessage] = useState('');
    const [existingRepoError, setExistingRepoError] = useState('');
  const [owner, setOwner] = useState('somalux254-ux');
  const [destination, setDestination] = useState('books');
  const destinationRef = useRef('books');
  const [repoName, setRepoName] = useState('');
  const [hasRights, setHasRights] = useState(true);
  const [sessionId, setSessionId] = useState('');
  const [repositoryCreated, setRepositoryCreated] = useState(false);
  const [uploadState, setUploadState] = useState('idle');
  const [completedFiles, setCompletedFiles] = useState(0);
  const [progressBytes, setProgressBytes] = useState(0);
  const [error, setError] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [folderQueue, setFolderQueue] = useState([]);
  const [folderPage, setFolderPage] = useState(1);

  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  const oversizedFile = files.find(file => file.size > MAX_FILE_BYTES);
  const exceedsFolderLimit = totalBytes > MAX_FOLDER_BYTES;
  const selectedAccount = accounts.find(account => account.owner === owner);
  const existingRepoAccount = accounts.find(account => account.owner === existingRepoOwner);
  const accountConfigured = selectedAccount?.configured === true && selectedAccount?.connected === true;
  const isBusy = ['preparing', 'uploading', 'finalizing'].includes(uploadState);
  const uploadedBytes = Math.min(progressBytes, totalBytes);
  const uploadPercent = totalBytes ? Math.min(90, Math.round((uploadedBytes / totalBytes) * 90)) : 0;
  const percent = uploadState === 'complete' ? 100 : ['finalizing', 'ready'].includes(uploadState) ? 95 : uploadPercent;
  const activeStep = uploadState === 'complete' ? IMPORT_STEPS.length
    : ['finalizing', 'ready'].includes(uploadState) ? 2
      : ['uploading', 'paused'].includes(uploadState) ? 1
        : uploadState === 'preparing' ? 0 : -1;
  const folderPageCount = Math.max(1, Math.ceil(folderQueue.length / FOLDERS_PER_PAGE));
  const visibleFolders = folderQueue.slice((folderPage - 1) * FOLDERS_PER_PAGE, folderPage * FOLDERS_PER_PAGE);
  const progressMessage = uploadState === 'complete' ? 'Complete'
    : uploadState === 'preparing' ? 'Preparing files'
      : ['finalizing', 'ready'].includes(uploadState) ? 'Creating repository and pushing files'
        : `${completedFiles.toLocaleString()} / ${files.length.toLocaleString()} files`;

  useEffect(() => {
    let active = true;
    setAccountsLoading(true);
    setAccountsError('');
    getFolderImportAccounts().then(result => {
      const availableAccounts = result.accounts || [];
      if (!active) return;
      setAccounts(availableAccounts);
      setOwner(ownerForDestination(availableAccounts, destinationRef.current, result.defaultOwner));
      setExistingRepoOwner(current => availableAccounts.some(item => item.owner === current)
        ? current : ownerForDestination(availableAccounts, 'pastpapers', result.defaultOwner));
    }).catch(accountError => {
      if (!active) return;
      setAccounts([]);
      setAccountsError(accountError.message || 'Could not load GitHub account status.');
    }).finally(() => {
      if (active) setAccountsLoading(false);
    });
    return () => { active = false; };
  }, [accountsRefreshKey]);

  const selectDestination = nextDestination => {
    if (isBusy || sessionId) return;
    destinationRef.current = nextDestination;
    setDestination(nextDestination);
    setOwner(ownerForDestination(accounts, nextDestination));
  };

  const loadUniversities = useCallback(async () => {
    setUniversitiesLoading(true);
    setUniversitiesError('');
    try {
      const allUniversities = [];
      let page = 1;
      let pageRows = [];
      do {
        const result = await fetchUniversities({
          page,
          pageSize: 100,
          includeCount: false,
          forceRefresh: true,
          columns: 'id, name',
        });
        pageRows = result.data || [];
        allUniversities.push(...pageRows);
        page += 1;
      } while (pageRows.length === 100);
      setUniversities(allUniversities);
      setSelectedUniversityId(current => allUniversities.some(university => String(university.id) === String(current))
        ? current : allUniversities[0]?.id || '');
      return allUniversities;
    } catch (loadError) {
      setUniversitiesError(loadError.message || 'Could not load universities.');
      return [];
    } finally {
      setUniversitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (destination === 'pastpapers') loadUniversities();
  }, [destination, loadUniversities]);

  const addUniversity = async () => {
    const name = newUniversityName.trim();
    if (!name) return;
    setSavingUniversity(true);
    setUniversitiesError('');
    try {
      const university = await createUniversitySubmission({ metadata: { name } });
      const refreshed = await loadUniversities();
      setUniversities(current => current.some(item => item.id === university.id) ? current : [...current, university]);
      setSelectedUniversityId(university.id);
      setNewUniversityName('');
      setShowAddUniversity(false);
      if (!refreshed.some(item => item.id === university.id)) {
        setUniversities(current => [...current.filter(item => item.id !== university.id), { id: university.id, name: university.name }]);
      }
    } catch (addError) {
      setUniversitiesError(addError.message || 'Could not add this university.');
    } finally {
      setSavingUniversity(false);
    }
  };

  const registerExistingRepository = async () => {
    if (!existingRepoName.trim() || !selectedUniversityId || !existingRepoAccount?.configured || !existingRepoAccount?.connected) return;
    setRegisteringExistingRepo(true);
    setExistingRepoError('');
    setExistingRepoMessage('');
    try {
      const result = await registerExistingPastPaperRepository({
        owner: existingRepoOwner,
        repoName: existingRepoName.trim(),
        universityId: selectedUniversityId,
      });
      setExistingRepoMessage(`${result.registeredCount} new papers added to ${result.university}; ${result.movedFromBooksCount || 0} matching records moved out of Books.`);
      setExistingRepoName('');
      clearPastPapersCache();
    } catch (registerError) {
      setExistingRepoError(registerError.message || 'Could not register papers from that repository.');
    } finally {
      setRegisteringExistingRepo(false);
    }
  };

  const handleFolderChange = event => {
    const selected = Array.from(event.target.files || []).sort((a, b) => relativePathFor(a).localeCompare(relativePathFor(b)));
    if (!selected.length) return;

    const rootName = selected[0]?.webkitRelativePath?.split('/')[0] || '';
    if (!rootName) return;

    const repoNameForFolder = makeRepoName(rootName);
    const item = {
      id: `${rootName}-${Date.now()}`,
      files: selected,
      folderName: rootName,
      repoName: repoNameForFolder,
      sessionId: '',
    };

    const updatedQueue = [...folderQueue.filter(entry => entry.folderName !== rootName), item];
    setFolderQueue(updatedQueue);
    setFolderPage(Math.ceil(updatedQueue.length / FOLDERS_PER_PAGE));
    setFiles(selected);
    setFolderName(rootName);
    setRepoName(repoNameForFolder);
    setSessionId('');
    setRepositoryCreated(false);
    uploadedPathsRef.current = new Set();
    setCompletedFiles(0);
    setProgressBytes(0);
    setRepoUrl('');
    setError('');
    setUploadState('idle');
    if (inputRef.current) inputRef.current.value = '';
  };

  const finishRepository = async (id, folderBytes, markComplete = true) => {
    setUploadState('finalizing');
    await finalizeFolderImport(id);
    for (let attempt = 0; attempt < 720; attempt += 1) {
      const status = await getFolderImportSession(id);
      if (status.status === 'complete') {
        setRepoUrl(status.repoUrl || '');
        setRepositoryCreated(Boolean(status.repoCreated));
        setUploadState(markComplete ? 'complete' : 'finalizing');
        setProgressBytes(folderBytes);
        return status;
      }
      if (status.status === 'ready') {
        setRepositoryCreated(Boolean(status.repoCreated));
        setUploadState('ready');
        setError(status.error || 'Repository creation or push failed.');
        return;
      }
      await wait(POLL_DELAY_MS);
    }
    setUploadState('ready');
    setError('Upload finalization is taking longer than expected. Retry to check its status.');
  };

  const retryFinalize = async () => {
    if (!sessionId) return;
    setError('');
    try {
      if (!repositoryCreated) {
        await updateFolderImportSession(sessionId, { repoName });
      }
      await finishRepository(sessionId, totalBytes);
    } catch (finalizeError) {
      setError(finalizeError.message || 'Repository finalization failed.');
      setUploadState('ready');
    }
  };

  const handleRepoNameChange = event => {
    const nextRepoName = event.target.value;
    setRepoName(nextRepoName);
    setFolderQueue(current => current.map(folder => (
      folder.folderName === folderName ? { ...folder, repoName: nextRepoName } : folder
    )));
  };

  const startUpload = async () => {
    setError('');
    const queue = folderQueue.length ? folderQueue : [{ files, folderName, repoName, sessionId }];
    if (!queue.length || !hasRights || !accountConfigured) return;

    setUploadState('preparing');

    try {
      for (let folderIndex = 0; folderIndex < queue.length; folderIndex += 1) {
        const folder = queue[folderIndex];
        const folderBytes = folder.files.reduce((total, file) => total + file.size, 0);
        const oversized = folder.files.find(file => file.size > MAX_FILE_BYTES);
        if (oversized) throw new Error(`${oversized.name} exceeds the 95 MB per-file limit.`);
        if (folderBytes > MAX_FOLDER_BYTES) throw new Error('A folder upload cannot exceed 10 GB.');

        setFiles(folder.files);
        setFolderName(folder.folderName);
        setRepoName(folder.repoName);
        setCompletedFiles(0);
        setProgressBytes(0);
        uploadedPathsRef.current = new Set();

        let activeSessionId = folder.sessionId;
        if (!activeSessionId) {
          const session = await createFolderImportSession({
            owner,
            universityId: destination === 'pastpapers' ? selectedUniversityId : null,
            repoName: folder.repoName,
            folderName: folder.folderName,
            fileCount: folder.files.length,
            totalBytes: folderBytes,
          });
          activeSessionId = session.id;
        }
        setSessionId(activeSessionId);

        setUploadState('uploading');
        let completedBytes = 0;
        for (let fileIndex = 0; fileIndex < folder.files.length; fileIndex += 1) {
          const file = folder.files[fileIndex];
          const relativePath = relativePathFor(file);
          const bytesBeforeCurrentFile = completedBytes;
          setCompletedFiles(fileIndex);
          await uploadFolderImportFile({
            sessionId: activeSessionId,
            file,
            relativePath,
            onProgress: loaded => setProgressBytes(bytesBeforeCurrentFile + loaded),
          });
          uploadedPathsRef.current.add(relativePath);
          completedBytes += file.size;
          setProgressBytes(completedBytes);
          setCompletedFiles(fileIndex + 1);
        }

        const finalized = await finishRepository(activeSessionId, folderBytes, folderIndex === queue.length - 1);
        if (finalized?.status !== 'complete') return;
      }
      if (destination === 'pastpapers') {
        clearPastPapersCache();
        localStorage.removeItem('cachedUniversities');
        setUniversities(await loadUniversities());
      }
      setUploadState('complete');
    } catch (uploadError) {
      setError(uploadError.message || 'Folder upload failed.');
      setUploadState(sessionId ? 'paused' : 'idle');
    }
  };

  const cancelUpload = async () => {
    if (sessionId) {
      try {
        await cancelFolderImport(sessionId);
      } catch (cancelError) {
        setError(cancelError.message || 'Could not cancel the staged upload.');
        return;
      }
    }
    setFiles([]);
    setFolderName('');
    setRepoName('');
    setSessionId('');
    setRepositoryCreated(false);
    setUploadState('idle');
    setProgressBytes(0);
    setCompletedFiles(0);
    setFolderQueue([]);
    setFolderPage(1);
    uploadedPathsRef.current = new Set();
    if (inputRef.current) inputRef.current.value = '';
  };

  const removeFolder = folderId => {
    const remaining = folderQueue.filter(folder => folder.id !== folderId);
    setFolderQueue(remaining);
    setFolderPage(currentPage => Math.min(currentPage, Math.max(1, Math.ceil(remaining.length / FOLDERS_PER_PAGE))));
    if (remaining.length) {
      setFiles(remaining[0].files);
      setFolderName(remaining[0].folderName);
      setRepoName(remaining[0].repoName);
    } else {
      setFiles([]);
      setFolderName('');
      setRepoName('');
    }
  };

  return (
    <section className="github-folder-import">
      <header className="github-folder-import__header">
        <div>
          <h1>GitHub</h1>
        </div>
      </header>

      <div className="github-folder-import__form">
        <div className="github-folder-import__field">
          <span className="github-folder-import__label">Source folder</span>
          <input
            ref={inputRef}
            className="github-folder-import__file-input"
            type="file"
            multiple
            webkitdirectory=""
            directory=""
            onChange={handleFolderChange}
            disabled={isBusy}
            aria-label="Choose a folder"
          />
          <button type="button" className="github-folder-import__button github-folder-import__button--secondary" onClick={() => inputRef.current?.click()} disabled={isBusy}>
            <FiFolder aria-hidden="true" />
            {folderQueue.length ? 'Add another folder' : (folderName || 'Choose folder')}
          </button>

          {folderQueue.length > 0 && (
            <div>
              <div className="github-folder-import__queue">
                {visibleFolders.map((folder, index) => (
                  <div className="github-folder-import__queue-item" key={folder.id}>
                    <span>{(folderPage - 1) * FOLDERS_PER_PAGE + index + 1}. {folder.folderName}</span>
                    <button type="button" onClick={() => removeFolder(folder.id)} disabled={isBusy} aria-label={`Remove ${folder.folderName}`}>
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
              {folderPageCount > 1 && (
                <div className="github-folder-import__queue-pagination">
                  <button type="button" className="github-folder-import__button github-folder-import__button--quiet" disabled={folderPage <= 1} onClick={() => setFolderPage(page => Math.max(1, page - 1))}>Prev</button>
                  <span>Page {folderPage} of {folderPageCount} ({folderQueue.length} folders)</span>
                  <button type="button" className="github-folder-import__button github-folder-import__button--quiet" disabled={folderPage >= folderPageCount} onClick={() => setFolderPage(page => Math.min(folderPageCount, page + 1))}>Next</button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="github-folder-import__field">
          <span className="github-folder-import__label">Destination</span>
          <div className="github-folder-import__destinations" role="group" aria-label="GitHub upload destination">
            <button
              type="button"
              className={`github-folder-import__destination ${destination === 'books' ? 'github-folder-import__destination--active' : ''}`}
              aria-pressed={destination === 'books'}
              onClick={() => selectDestination('books')}
              disabled={isBusy || Boolean(sessionId)}
            >
              <FiBookOpen aria-hidden="true" /> Books
            </button>
            <button
              type="button"
              className={`github-folder-import__destination ${destination === 'pastpapers' ? 'github-folder-import__destination--active' : ''}`}
              aria-pressed={destination === 'pastpapers'}
              onClick={() => selectDestination('pastpapers')}
              disabled={isBusy || Boolean(sessionId)}
            >
              <FiFileText aria-hidden="true" /> Past Papers
            </button>
          </div>
          <div className="github-folder-import__account">
            <span>GitHub account</span>
            <strong>{owner}</strong>
          </div>
          {accountsLoading && <p className="github-folder-import__connection">Checking GitHub connection...</p>}
          {!accountsLoading && accountsError && (
            <div className="github-folder-import__connection github-folder-import__connection--error" role="alert">
              <span>{accountsError}</span>
              <button type="button" className="github-folder-import__button github-folder-import__button--quiet" onClick={() => setAccountsRefreshKey(value => value + 1)}>
                <FiRefreshCw aria-hidden="true" /> Retry account check
              </button>
            </div>
          )}
          {!accountsLoading && !accountsError && selectedAccount?.connected && (
            <p className="github-folder-import__connection github-folder-import__connection--connected">
              Connected to GitHub as {selectedAccount.accountLogin}.
            </p>
          )}
          {!accountsLoading && !accountsError && selectedAccount?.configured && !selectedAccount.connected && (
            <p className="github-folder-import__connection github-folder-import__connection--error" role="alert">
              {selectedAccount.connectionError || 'GitHub token could not be verified.'}
            </p>
          )}
          {!accountsLoading && !accountsError && !selectedAccount?.configured && (
            <p className="github-folder-import__notice">The selected account has no upload token configured on the backend.</p>
          )}
        </div>

        {destination === 'pastpapers' && (
          <div className="github-folder-import__field">
            <label className="github-folder-import__label" htmlFor="github-folder-university">University for these papers</label>
            <select
              id="github-folder-university"
              className="github-folder-import__text-input"
              value={selectedUniversityId}
              onChange={event => setSelectedUniversityId(event.target.value)}
              disabled={universitiesLoading || isBusy || Boolean(sessionId)}
            >
              <option value="">{universitiesLoading ? 'Loading universities...' : 'Select university'}</option>
              {universities.map(university => <option key={university.id} value={university.id}>{university.name}</option>)}
            </select>
            <button
              type="button"
              className="github-folder-import__button github-folder-import__button--quiet github-folder-import__add-university"
              onClick={() => setShowAddUniversity(value => !value)}
              disabled={isBusy || Boolean(sessionId)}
            >
              <FiPlus aria-hidden="true" /> {showAddUniversity ? 'Cancel' : 'Add university'}
            </button>
            {showAddUniversity && (
              <div className="github-folder-import__add-university-form">
                <input
                  className="github-folder-import__text-input"
                  value={newUniversityName}
                  onChange={event => setNewUniversityName(event.target.value)}
                  placeholder="University name"
                  aria-label="New university name"
                  maxLength={160}
                />
                <button
                  type="button"
                  className="github-folder-import__button github-folder-import__button--primary"
                  onClick={addUniversity}
                  disabled={savingUniversity || !newUniversityName.trim()}
                >
                  {savingUniversity ? 'Adding...' : 'Save university'}
                </button>
              </div>
            )}
            {universitiesError && (
              <div className="github-folder-import__connection github-folder-import__connection--error" role="alert">
                <span>{universitiesError}</span>
                <button type="button" className="github-folder-import__button github-folder-import__button--quiet" onClick={loadUniversities}>
                  <FiRefreshCw aria-hidden="true" /> Retry
                </button>
              </div>
            )}
            {!universitiesLoading && !universitiesError && !universities.length && <p className="github-folder-import__notice">Add a university before uploading past papers.</p>}
            <div className="github-folder-import__add-university-form">
              <select
                className="github-folder-import__text-input"
                value={existingRepoOwner}
                onChange={event => setExistingRepoOwner(event.target.value)}
                aria-label="GitHub account for existing repository"
                disabled={registeringExistingRepo || !selectedUniversityId}
              >
                {accounts.map(account => <option key={account.owner} value={account.owner}>{account.owner}</option>)}
              </select>
              <input
                className="github-folder-import__text-input"
                value={existingRepoName}
                onChange={event => setExistingRepoName(event.target.value)}
                placeholder="Existing GitHub repository name"
                aria-label="Existing GitHub repository name"
                disabled={registeringExistingRepo || !selectedUniversityId}
              />
              <button
                type="button"
                className="github-folder-import__button github-folder-import__button--secondary"
                onClick={registerExistingRepository}
                disabled={registeringExistingRepo || !selectedUniversityId || !existingRepoName.trim() || !existingRepoAccount?.configured || !existingRepoAccount?.connected}
              >
                {registeringExistingRepo ? 'Checking repository...' : 'Register existing repository'}
              </button>
            </div>
            {existingRepoMessage && <p className="github-folder-import__connection github-folder-import__connection--connected" role="status">{existingRepoMessage}</p>}
            {existingRepoError && <p className="github-folder-import__connection github-folder-import__connection--error" role="alert">{existingRepoError}</p>}
          </div>
        )}

        <label className="github-folder-import__field" htmlFor="github-folder-repo-name">
          <span className="github-folder-import__label">Repository name</span>
          <input
            id="github-folder-repo-name"
            className="github-folder-import__text-input"
            value={repoName}
            onChange={handleRepoNameChange}
            maxLength={100}
            disabled={isBusy || Boolean(sessionId && uploadState !== 'ready') || repositoryCreated}
          />
        </label>

        {files.length > 0 && (
          <div className="github-folder-import__summary">
            <span>{files.length.toLocaleString()} files</span>
            <span>{formatBytes(totalBytes)}</span>
            <span>Public</span>
          </div>
        )}

        <label className="github-folder-import__rights">
          <input type="checkbox" checked={hasRights} onChange={event => setHasRights(event.target.checked)} disabled={isBusy} required />
          <span>I have permission to store and distribute these files.</span>
        </label>

        {(isBusy || uploadState === 'paused' || uploadState === 'ready' || uploadState === 'complete') && (
          <div className="github-folder-import__progress-wrap" aria-live="polite">
            <div className="github-folder-import__progress-label">
              <span>{progressMessage}</span>
              <span>{percent}%</span>
            </div>
            <ol className="github-folder-import__steps" aria-label="Import stages">
              {IMPORT_STEPS.map((step, index) => {
                const isComplete = index < activeStep;
                const isCurrent = index === activeStep && uploadState !== 'complete';
                const stateClass = isComplete ? 'github-folder-import__step--complete'
                  : isCurrent ? 'github-folder-import__step--current' : '';
                return (
                  <li
                    key={step}
                    className={`github-folder-import__step ${stateClass}`}
                    aria-current={isCurrent ? 'step' : undefined}
                  >
                    <span className="github-folder-import__step-number" aria-hidden="true">{index + 1}</span>
                    <span>{step}</span>
                  </li>
                );
              })}
            </ol>
            <div
              className="github-folder-import__progress-track"
              role="progressbar"
              aria-label="Repository upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={`${percent}% complete`}
            >
              <div className="github-folder-import__progress-fill" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}

        {oversizedFile && <p className="github-folder-import__notice">{oversizedFile.name} exceeds the 95 MB per-file limit.</p>}
        {exceedsFolderLimit && <p className="github-folder-import__notice">A folder upload cannot exceed 10 GB.</p>}
        {error && <p className="github-folder-import__error" role="alert">{error}</p>}
        {repoUrl && <a className="github-folder-import__success" href={repoUrl} target="_blank" rel="noreferrer"><FiCheckCircle aria-hidden="true" /> Open {repoName}</a>}

        <div className="github-folder-import__actions">
          {uploadState === 'ready' && sessionId ? (
            <button type="button" className="github-folder-import__button github-folder-import__button--primary" onClick={retryFinalize}>
              <FiUpload aria-hidden="true" /> {repositoryCreated ? 'Retry file upload' : 'Retry repository creation'}
            </button>
          ) : uploadState === 'complete' ? (
            <button type="button" className="github-folder-import__button github-folder_import__button--primary" onClick={cancelUpload}>
              <FiFolder aria-hidden="true" /> Choose another folder
            </button>
          ) : (
            <button type="button" className="github-folder-import__button github-folder-import__button--primary" onClick={startUpload} disabled={isBusy || accountsLoading || Boolean(accountsError) || !files.length || !repoName || !hasRights || !accountConfigured || Boolean(oversizedFile) || exceedsFolderLimit}>
              <FiUpload aria-hidden="true" /> {sessionId ? 'Resume upload' : 'Create repository and upload'}
            </button>
          )}
          {sessionId && !isBusy && uploadState !== 'complete' && (
            <button type="button" className="github-folder-import__button github-folder-import__button--quiet" onClick={cancelUpload}>
              <FiX aria-hidden="true" /> Cancel
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

export default GitHubFolderImport;
import React, { useEffect, useRef, useState } from 'react';
import { FiFolder, FiUpload, FiX, FiCheckCircle } from 'react-icons/fi';
import {
  cancelFolderImport,
  createFolderImportSession,
  finalizeFolderImport,
  getFolderImportAccounts,
  getFolderImportSession,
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

const GitHubFolderImport = () => {
  const inputRef = useRef(null);
  const uploadedPathsRef = useRef(new Set());
  const [files, setFiles] = useState([]);
  const [folderName, setFolderName] = useState('');
  const [accounts, setAccounts] = useState([{ owner: 'somalux254-ux', configured: false }]);
  const [owner, setOwner] = useState('somalux254-ux');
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
  const accountConfigured = accounts.find(account => account.owner === owner)?.configured === true;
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
    getFolderImportAccounts().then(result => {
      setAccounts(result.accounts || []);
      setOwner(result.defaultOwner || 'somalux254-ux');
    }).catch(accountError => {
      setError(accountError.message || 'Could not load configured GitHub accounts.');
    });
  }, []);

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

        await finishRepository(activeSessionId, folderBytes, folderIndex === queue.length - 1);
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

        <label className="github-folder-import__field" htmlFor="github-folder-owner">
          <span className="github-folder-import__label">GitHub account</span>
          <select
            id="github-folder-owner"
            className="github-folder-import__text-input"
            value={owner}
            onChange={event => setOwner(event.target.value)}
            disabled={isBusy || Boolean(sessionId)}
          >
            {accounts.map(account => (
              <option key={account.owner} value={account.owner}>
                {account.owner}{account.configured ? '' : ' (token not configured)'}
              </option>
            ))}
          </select>
        </label>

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
        {!accountConfigured && <p className="github-folder-import__notice">The selected account has no upload token configured on the backend.</p>}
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
            <button type="button" className="github-folder-import__button github-folder-import__button--primary" onClick={startUpload} disabled={isBusy || !files.length || !repoName || !hasRights || !accountConfigured || Boolean(oversizedFile) || exceedsFolderLimit}>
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
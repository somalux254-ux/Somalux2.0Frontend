import React, { useEffect, useState, useRef } from 'react';
import { FiCheck, FiDownload, FiFolder, FiPlus, FiTrash2, FiX } from 'react-icons/fi';
import { motion } from 'framer-motion';
import styled from 'styled-components';
import {
  addCustomFolder,
  checkDownloadLimit,
  getCustomFolders,
  getSelectedFolder,
  recordDownload,
  removeCustomFolder,
  setSelectedFolder,
  setSelectedFolder as saveSelectedFolder
} from './downloadServices';
import { API_URL as API_BASE } from '../../config';
import './PastPapersAutoDownload.css';

export const FolderSelectModal = ({ isOpen, onClose, onFolderSelect, currentFolder }) => {
  const [defaultFolders, setDefaultFolders] = useState([]);
  const [customFolders, setCustomFolders] = useState([]);
  const [selectedFolder, setSelectedFolder] = useState(currentFolder || 'Downloads');
  const [newFolderName, setNewFolderName] = useState('');
  const [parentFolder, setParentFolder] = useState('Downloads');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showNotification, setShowNotification] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState('');
  const [notificationType, setNotificationType] = useState('success');

  useEffect(() => {
    if (!isOpen) return;
    setDefaultFolders([{ name: 'Downloads', path: 'Downloads', size: 0 }]);
    setCustomFolders(getCustomFolders().filter(folder =>
      folder.path === 'Downloads' || folder.path.startsWith('Downloads/')
    ));
  }, [isOpen]);

  const createFolder = async () => {
    if (!newFolderName.trim()) {
      setError('Folder name required');
      return;
    }

    try {
      setLoading(true);
      setError('');
      const response = await fetch(`${API_BASE}/api/elib/download-folders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderName: newFolderName.trim(), parentFolder })
      });
      const data = await response.json();
      if (!data.ok) {
        setError(data.error || 'Failed to create');
        return;
      }

      addCustomFolder(data.folderPath, newFolderName.trim());
      setCustomFolders(getCustomFolders().filter(folder =>
        folder.path === 'Downloads' || folder.path.startsWith('Downloads/')
      ));
      setSelectedFolder(data.folderPath);
      saveSelectedFolder(data.folderPath);
      onFolderSelect(data.folderPath);
      setNewFolderName('');
      setParentFolder('Downloads');
      setShowNewFolderInput(false);
      setNotificationMessage(newFolderName.trim());
      setNotificationType('success');
      setShowNotification(true);
      setTimeout(() => setShowNotification(false), 2000);
    } catch (err) {
      setError(`Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const deleteCustomFolder = (folderPath) => {
    const folderName = folderPath.split('/').pop();
    if (!window.confirm(`Delete ${folderName}?`)) return;

    setLoading(true);
    setError('');
    fetch(`${API_BASE}/api/elib/download-folders`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderPath })
    })
      .then(res => res.json())
      .then(data => {
        if (!data.ok) {
          setError(`❌ ${data.error || 'Delete failed'}`);
          return;
        }
        removeCustomFolder(folderPath);
        setCustomFolders(getCustomFolders().filter(folder =>
          folder.path === 'Downloads' || folder.path.startsWith('Downloads/')
        ));
        if (selectedFolder === folderPath) {
          setSelectedFolder('Downloads');
          saveSelectedFolder('Downloads');
        }
        setNotificationMessage(folderName);
        setNotificationType('warning');
        setShowNotification(true);
        setTimeout(() => setShowNotification(false), 2000);
      })
      .catch(err => setError(`❌ ${err.message}`))
      .finally(() => setLoading(false));
  };

  const handleConfirm = () => {
    if (!selectedFolder) {
      setError('Select a folder');
      return;
    }
    saveSelectedFolder(selectedFolder);
    onFolderSelect(selectedFolder);
    onClose();
  };

  if (!isOpen) return null;
  const allFolders = [...defaultFolders, ...customFolders];

  return (
    <div className="folder-modal-overlay">
      <div className="folder-modal">
        <div className="folder-modal-header">
          <h2 className="folder-modal-title">📁 Select Folder</h2>
          <button className="folder-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={20} />
          </button>
        </div>
        <div className="folder-modal-content">
          <div className="folders-container">
            {loading ? (
              <div className="loading-message">Loading...</div>
            ) : allFolders.length === 0 ? (
              <div className="empty-message">No folders</div>
            ) : (
              <div className="folders-list">
                {defaultFolders.length > 0 && (
                  <div className="folders-section">
                    <div className="folders-group">
                      {defaultFolders.map(folder => (
                        <button
                          key={folder.path}
                          className={`folder-button ${selectedFolder === folder.path ? 'selected' : ''}`}
                          onClick={() => setSelectedFolder(folder.path)}
                        >
                          <FiFolder size={16} /><span>{folder.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {customFolders.length > 0 && (
                  <div className="folders-section">
                    <div style={{ fontSize: '11px', color: '#888', marginBottom: '8px', paddingLeft: '4px' }}>
                      {customFolders.length} subfolder{customFolders.length !== 1 ? 's' : ''}
                    </div>
                    <div className="folders-group">
                      {customFolders.map(folder => (
                        <div key={folder.path} className="folder-item custom">
                          <button
                            className={`folder-button ${selectedFolder === folder.path ? 'selected' : ''}`}
                            onClick={() => setSelectedFolder(folder.path)}
                          >
                            <FiFolder size={16} /><span>{folder.name}</span>
                          </button>
                          <button
                            className="btn-delete-folder"
                            onClick={() => deleteCustomFolder(folder.path)}
                            title="Delete"
                          >
                            <FiTrash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          {showNewFolderInput && (
            <div className="create-folder-section">
              <div className="new-folder-input">
                <select
                  value={parentFolder}
                  onChange={event => setParentFolder(event.target.value)}
                  className="input-field"
                  style={{ marginBottom: '8px' }}
                >
                  {defaultFolders.map(folder => <option key={folder.path} value={folder.path}>{folder.name}</option>)}
                  {customFolders.map(folder => <option key={folder.path} value={folder.path}>{folder.name}</option>)}
                </select>
                <input
                  type="text"
                  placeholder="Folder name"
                  value={newFolderName}
                  onChange={event => setNewFolderName(event.target.value)}
                  onKeyPress={event => event.key === 'Enter' && createFolder()}
                  className="input-field"
                  autoFocus
                  style={{ marginBottom: '8px' }}
                />
                <div className="button-group">
                  <button className="btn-confirm" onClick={createFolder} disabled={loading}>Create</button>
                </div>
              </div>
            </div>
          )}
          {error && <div className="error-message" style={{ marginTop: '12px' }}>{error}</div>}
        </div>
        {showNotification && (
          <div className={`folder-notification-overlay ${notificationType}`}>
            <div className={`folder-notification-card ${notificationType}`}>
              <div className={`notification-icon ${notificationType}`}>✓</div>
              <div className="notification-text">
                {notificationType === 'success' ? (
                  <>
                    <div className={`notification-title ${notificationType}`}>Created</div>
                    <div className={`notification-folder ${notificationType}`}>{notificationMessage}</div>
                  </>
                ) : (
                  <>
                    <div className={`notification-title ${notificationType}`}>{notificationMessage}</div>
                    <div className={`notification-folder ${notificationType}`}>deleted</div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="folder-modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={loading}>Cancel</button>
          {!showNewFolderInput && (
            <button
              className="btn btn-new-folder"
              onClick={() => setShowNewFolderInput(true)}
              disabled={loading}
              title="Create a new folder"
            >
              <FiPlus size={16} /> New Folder
            </button>
          )}
          <button className="btn btn-primary" onClick={handleConfirm} disabled={loading || !selectedFolder}>
            <FiCheck size={16} /> Confirm
          </button>
        </div>
      </div>
    </div>
  );
};

const DownloadLimitModal = ({ isOpen, onClose, limit }) => {
  if (!isOpen) return null;
  return (
    <div className="download-limit-modal-overlay" onClick={onClose}>
      <div className="download-limit-modal-content" onClick={event => event.stopPropagation()}>
        <div className="download-limit-modal-body">
          <h3 className="limit-title">Daily Download Limit</h3>
          <p className="limit-message">You've reached your {limit} downloads for today</p>
        </div>
        <div className="download-limit-modal-footer">
          <button onClick={onClose} className="btn-secondary">Later</button>
        </div>
      </div>
    </div>
  );
};

const ProgressContainer = styled(motion.div)`
  position: fixed;
  bottom: 20px;
  right: 20px;
  background: rgba(20, 30, 48, 0.95);
  border: 1px solid rgba(99, 102, 241, 0.3);
  border-radius: 12px;
  padding: 16px;
  min-width: 280px;
  backdrop-filter: blur(10px);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
  z-index: 9999;
`;

const ProgressLabel = styled.div`
  color: #e5e7eb;
  font-size: 0.9rem;
  font-weight: 500;
  margin-bottom: 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const ProgressBarBg = styled.div`
  width: 100%;
  height: 6px;
  background: rgba(255, 255, 255, 0.1);
  border-radius: 3px;
  overflow: hidden;
  margin-bottom: 8px;
`;

const ProgressBarFill = styled(motion.div)`
  height: 100%;
  background: linear-gradient(90deg, #6366f1, #8b5cf6);
  border-radius: 3px;
`;

const ProgressStats = styled.div`
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: #9ca3af;
  gap: 8px;
`;

const CloseButton = styled.button`
  position: absolute;
  top: 8px;
  right: 8px;
  background: none;
  border: none;
  color: #9ca3af;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;

  &:hover {
    color: #e5e7eb;
  }
`;

export const DownloadProgressTracker = ({
  isVisible,
  filename,
  progress,
  downloadedBytes,
  totalBytes,
  speed,
  timeRemaining,
  onClose,
}) => {
  if (!isVisible) return null;

  const progressPercent = Math.min(progress || 0, 100);
  const speedMBps = speed ? (speed / (1024 * 1024)).toFixed(2) : '0.00';
  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const index = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${parseFloat((bytes / Math.pow(1024, index)).toFixed(2))} ${sizes[index]}`;
  };
  const formatTime = (seconds) => {
    if (!seconds || seconds === Infinity) return '--:--';
    if (seconds < 60) return `${Math.ceil(seconds)}s`;
    return `${Math.floor(seconds / 60)}m ${Math.ceil(seconds % 60)}s`;
  };

  return (
    <ProgressContainer initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}>
      <CloseButton onClick={onClose}>✕</CloseButton>
      <ProgressLabel title={filename}>📥 {filename}</ProgressLabel>
      <ProgressBarBg>
        <ProgressBarFill
          initial={{ width: 0 }}
          animate={{ width: `${progressPercent}%` }}
          transition={{ duration: 0.3 }}
        />
      </ProgressBarBg>
      <ProgressStats>
        <span>{progressPercent.toFixed(0)}%</span>
        <span>{formatBytes(downloadedBytes)} / {formatBytes(totalBytes)}</span>
        <span>{speedMBps} MB/s</span>
        <span>{formatTime(timeRemaining)}</span>
      </ProgressStats>
    </ProgressContainer>
  );
};

export class DownloadOptimizer {
  constructor(options = {}) {
    this.maxConcurrentChunks = options.maxConcurrentChunks || 4;
    this.chunkSize = options.chunkSize || 1024 * 1024;
    this.cacheDBName = 'SomaLuxDownloads';
    this.retryAttempts = options.retryAttempts || 3;
    this.retryDelay = options.retryDelay || 1000;
  }

  async downloadFile(url, filename, onProgress = null) {
    const cachedBlob = await this.getCachedFile(filename);
    if (cachedBlob) {
      this.triggerDownload(cachedBlob, filename);
      return;
    }

    const response = await this.fetchWithRetry(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const contentLength = parseInt(response.headers.get('content-length') || 0);
    const chunks = [];
    let downloadedBytes = 0;
    const reader = response.body.getReader();

    while (true) {
      try {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        downloadedBytes += value.length;
        if (onProgress && contentLength > 0) {
          onProgress((downloadedBytes / contentLength) * 100, downloadedBytes, contentLength);
        }
      } catch (error) {
        reader.cancel();
        throw error;
      }
    }

    const blob = new Blob(chunks, {
      type: response.headers.get('content-type') || 'application/octet-stream'
    });
    await this.cacheFile(filename, blob);
    this.triggerDownload(blob, filename);
  }

  async fetchWithRetry(url, attempt = 0) {
    try {
      return await fetch(url, {
        method: 'GET',
        cache: 'force-cache',
        headers: {
          'Accept-Encoding': 'gzip, deflate, br',
          'Cache-Control': 'max-age=31536000',
        },
        priority: 'high',
      });
    } catch (error) {
      if (attempt < this.retryAttempts) {
        await this.delay(this.retryDelay * Math.pow(2, attempt));
        return this.fetchWithRetry(url, attempt + 1);
      }
      throw error;
    }
  }

  async downloadLargeFile(url, filename, onProgress = null) {
    const headResponse = await this.fetchWithRetry(url);
    const contentLength = parseInt(headResponse.headers.get('content-length') || 0);
    if (contentLength < 5 * 1024 * 1024) {
      return this.downloadFile(url, filename, onProgress);
    }

    const chunkCount = Math.ceil(contentLength / this.chunkSize);
    const chunks = new Array(chunkCount);
    let downloadedBytes = 0;
    const reportProgress = bytes => {
      downloadedBytes += bytes;
      if (onProgress) {
        onProgress((downloadedBytes / contentLength) * 100, downloadedBytes, contentLength);
      }
    };

    const activeDownloads = [];
    for (let index = 0; index < chunkCount; index++) {
      activeDownloads.push(this.downloadChunk(url, index, chunks).then(reportProgress));
      if (activeDownloads.length >= this.maxConcurrentChunks) {
        await Promise.race(activeDownloads);
        activeDownloads.splice(0, activeDownloads.length - (this.maxConcurrentChunks - 1));
      }
    }

    await Promise.all(activeDownloads);
    const blob = new Blob(chunks, { type: 'application/octet-stream' });
    await this.cacheFile(filename, blob);
    this.triggerDownload(blob, filename);
  }

  async downloadChunk(url, chunkIndex, chunks) {
    const response = await this.fetchWithRetry(url);
    const reader = response.body.getReader();
    const chunk = [];
    let bytesRead = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunk.push(value);
      bytesRead += value.length;
    }

    chunks[chunkIndex] = new Uint8Array(
      chunk.reduce((accumulator, value) => new Uint8Array([...accumulator, ...value]))
    );
    return bytesRead;
  }

  async cacheFile(filename, blob) {
    try {
      const db = await this.openDB();
      const transaction = db.transaction('files', 'readwrite');
      const objectStore = transaction.objectStore('files');
      await new Promise((resolve, reject) => {
        const request = objectStore.put({ filename, blob, timestamp: Date.now(), size: blob.size });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve();
      });
    } catch (error) {
    }
  }

  async getCachedFile(filename) {
    try {
      const db = await this.openDB();
      const transaction = db.transaction('files', 'readonly');
      const objectStore = transaction.objectStore('files');
      return new Promise((resolve, reject) => {
        const request = objectStore.get(filename);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result ? request.result.blob : null);
      });
    } catch (error) {
      return null;
    }
  }

  triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    }, 100);
  }

  openDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.cacheDBName, 1);
      request.onupgradeneeded = event => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('files')) {
          const objectStore = db.createObjectStore('files', { keyPath: 'filename' });
          objectStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }

  formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const decimalPlaces = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const index = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, index)).toFixed(decimalPlaces))} ${sizes[index]}`;
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async clearCache() {
    try {
      const db = await this.openDB();
      const transaction = db.transaction('files', 'readwrite');
      await new Promise((resolve, reject) => {
        const request = transaction.objectStore('files').clear();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve();
      });
    } catch (error) {
    }
  }

  async getCacheStats() {
    try {
      const db = await this.openDB();
      const transaction = db.transaction('files', 'readonly');
      const objectStore = transaction.objectStore('files');
      return new Promise((resolve, reject) => {
        const request = objectStore.getAll();
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const files = request.result;
          const totalSize = files.reduce((sum, file) => sum + file.size, 0);
          resolve({
            fileCount: files.length,
            totalSize,
            formattedSize: this.formatBytes(totalSize),
            files: files.map(file => ({
              filename: file.filename,
              size: this.formatBytes(file.size),
              timestamp: new Date(file.timestamp).toLocaleString(),
            })),
          });
        };
      });
    } catch (error) {
      return null;
    }
  }
}

export const downloadOptimizer = new DownloadOptimizer({
  maxConcurrentChunks: 4,
  chunkSize: 1024 * 1024,
  retryAttempts: 3,
  retryDelay: 1000,
});

const IconDownloadButton = styled(motion.button)`
  background: transparent; /* Keep background transparent */
  border: none;
  cursor: pointer;
  padding: 8px;
  color: #d3d3d3; /* Changed text/icon color to lightgrey */
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s ease;
  margin-left: 0; /* Aligns to the left corner */

  &:hover {
    color: #b0b0b0; /* Slightly darker lightgrey for hover effect */
  }

  &:disabled {
    opacity: 0.7;
    cursor: not-allowed;
  }
`;

const FullDownloadButton = styled(motion.button)`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #2a3942;
  background: transparent;
  color: #e5e7eb;
  cursor: pointer;
  transition: transform .15s ease, background .15s ease, border-color .15s ease;
  font-size: 0.8rem;
  font-weight: 500;
  white-space: nowrap;
  flex: 0 1 auto;
  min-width: auto;

  &:hover {
    transform: translateY(-1px);
    border-color: #6366f1;
    background: transparent;
  }

  &:disabled {
    opacity: 0.7;
    cursor: not-allowed;
  }
  
  /* When used with BookPanel styles */
  &.btn-readBKP {
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid #2a3942;
    background: transparent;
    color: #e5e7eb;
    font-size: 0.8rem;
    font-weight: 500;
    display: inline-flex;
    gap: 6px;
  }

  &.btn-readBKP:hover {
    transform: translateY(-1px);
    border-color: #6366f1;
    background: transparent;
  }

  &.btn-readBKP.btn-action-primaryBKP:first-child:hover {
    border-color: #06b6d4;
    color: #06b6d4;
  }
  
  @media (max-width: 640px) {
    padding: 5px 8px;
    font-size: 0.75rem;
    gap: 4px;
  }
  
  @media (max-width: 480px) {
    padding: 4px 6px;
    font-size: 0.7rem;
    gap: 3px;
  }
`;

// High-speed download utility with streaming and caching
const highSpeedDownload = async (url, filename, folderPath = null) => {
  try {
    // Use DownloadOptimizer for maximum performance
    const response = await fetch(url, {
      method: 'GET',
      cache: 'force-cache', // Use browser cache aggressively
      headers: {
        'Accept-Encoding': 'gzip, deflate, br',
        'Priority': 'high',
      },
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const chunks = [];

    // Stream response for memory efficiency
    const reader = response.body.getReader();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }

    // Create blob from chunks
    const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/octet-stream' });

    // Trigger download immediately - include folder path in filename if provided
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = folderPath ? `${folderPath}/${filename}` : filename;
    document.body.appendChild(a);
    a.click();

    // Clean up
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    }, 50);

    // Store in IndexedDB for offline access
    if (typeof window !== 'undefined' && window.indexedDB) {
      try {
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open('SomaLuxDownloads', 1);
          req.onupgradeneeded = (e) => {
            const objStore = e.target.result.createObjectStore('files', { keyPath: 'filename' });
            objStore.createIndex('timestamp', 'timestamp', { unique: false });
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });

        const transaction = db.transaction('files', 'readwrite');
        transaction.objectStore('files').put({
          filename,
          blob,
          timestamp: Date.now(),
          size: blob.size,
        });
      } catch  {
      }
    }
  } catch (error) {
    throw error;
  }
};

export const Download = ({
  book,
  file,
  paper,
  variant = 'icon',
  onDownloadStart,
  onDownloadComplete,
  downloadText = 'Save',
  downloadingText = 'Saving...',
  user,
  className,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [limitInfo, setLimitInfo] = useState(null);
  const [selectedFolder, setSelectedFolderState] = useState(() => getSelectedFolder());
  const [showFolderModal, setShowFolderModal] = useState(false);
  const abortControllerRef = useRef(null);

  // Handle case where neither book nor file is provided
  if (!book && !file) {
    return null;
  }

  const handleDownload = async (e) => {
    e.stopPropagation();

    // Check download limit for non-premium users
    const limitCheck = checkDownloadLimit(user);
    if (!limitCheck.allowed) {
      setLimitInfo(limitCheck);
      setShowLimitModal(true);
      return;
    }

    try {
      if (onDownloadStart) {
        const ok = await onDownloadStart();
        if (ok === false) return;
      }
    } catch {
      return;
    }

    setDownloading(true);
    abortControllerRef.current = new AbortController();

    try {
      // If a direct file URL is provided
      if (file) {
        await highSpeedDownload(
          file.url,
          file.filename || file.url.split('/').pop(),
          selectedFolder
        );
        // Record the download
        await recordDownload(user, 'file', file.id || file.filename, file.filename);
      }
      // If a book object is provided (legacy support)
      else if (book) {
        if (book.downloadUrl) {
          // If book has a direct download URL
          await highSpeedDownload(
            book.downloadUrl,
            book.downloadFilename || `${book.title.replace(/\s+/g, '_')}.${book.fileFormat || 'txt'}`,
            selectedFolder
          );
          // Record the download
          await recordDownload(user, 'book', book.id, book.title);
        } else {
          // Fallback to generating a sample text file (original behavior)
          await generateSampleDownload(book, selectedFolder);
          // Record the download
          await recordDownload(user, 'book_sample', book.id, book.title);
        }
      }

      setDownloading(false);
      if (onDownloadComplete) onDownloadComplete();
    } catch (error) {
      setDownloading(false);
      if (onDownloadComplete) onDownloadComplete(error);
    }
  };

  const generateSampleDownload = (book, folderPath = null) => {
    const sampleContent = `${book.title} - Sample\nby ${book.author}\n\n${book.sampleText || 'No sample content available'}`;
    const blob = new Blob([sampleContent], { type: 'text/plain' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = folderPath ? `${folderPath}/${book.title.replace(/\s+/g, '_')}_Sample.txt` : `${book.title.replace(/\s+/g, '_')}_Sample.txt`;
    document.body.appendChild(a);
    a.click();

    // Clean up
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    }, 50);
  };

  if (variant === 'full') {
    return (
      <>
        <FolderSelectModal
          isOpen={showFolderModal}
          onClose={() => setShowFolderModal(false)}
          onFolderSelect={(folder) => {
            setSelectedFolderState(folder);
            setSelectedFolder(folder);
          }}
          currentFolder={selectedFolder}
        />
        <FullDownloadButton
          onClick={handleDownload}
          disabled={downloading}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          aria-label={`Download ${book?.title || paper?.title || file?.filename || 'file'}`}
          className={className}
          style={{ borderColor: '#06b6d4', color: '#06b6d4' }}
        >
          <FiDownload size={18} />
          {downloading ? downloadingText : downloadText}
        </FullDownloadButton>
        <DownloadLimitModal
          isOpen={showLimitModal}
          onClose={() => setShowLimitModal(false)}
          remaining={limitInfo?.remaining}
          limit={limitInfo?.limit}
          error={limitInfo?.error}
        />
      </>
    );
  }

  return (
    <>
      <FolderSelectModal
        isOpen={showFolderModal}
        onClose={() => setShowFolderModal(false)}
        onFolderSelect={(folder) => {
          setSelectedFolderState(folder);
          setSelectedFolder(folder);
        }}
        currentFolder={selectedFolder}
      />
      <IconDownloadButton
        onClick={handleDownload}
        disabled={downloading}
        title={`Download ${book?.title || file?.filename || 'file'}`}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        aria-label={`Download ${book?.title || file?.filename || 'file'}`}
      >
        <FiDownload size={18} />
      </IconDownloadButton>
      <DownloadLimitModal
        isOpen={showLimitModal}
        onClose={() => setShowLimitModal(false)}
        remaining={limitInfo?.remaining}
        limit={limitInfo?.limit}
        error={limitInfo?.error}
      />
    </>
  );
};
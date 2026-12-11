import { getBackendOrigin } from './api';
import { supabase } from '../Books/supabaseClient';

const ENDPOINT = '/api/admin/github-folder-import';

async function getAccessToken(forceRefresh = false) {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const session = data?.session;

  if (!forceRefresh && session?.access_token && (session.expires_at || 0) * 1000 > Date.now() + 60_000) {
    const { data: userData, error: userError } = await supabase.auth.getUser(session.access_token);
    if (!userError && userData?.user) return session.access_token;
  }

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    throw new Error('Your session expired or is invalid. Sign in again.');
  }
  if (!refreshed?.session?.access_token) throw new Error('Your session expired or is invalid. Sign in again.');
  return refreshed.session.access_token;
}

async function request(path, { method = 'GET', body } = {}) {
  return authenticatedRequest(path, { method, body });
}

async function authenticatedRequest(path, { method = 'GET', body } = {}, allowRetry = true) {
  const token = await getAccessToken(!allowRetry);
  const response = await fetch(`${getBackendOrigin()}${ENDPOINT}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 && allowRetry) {
    return authenticatedRequest(path, { method, body }, false);
  }
  if (!response.ok) {
    const error = new Error(result.error || `Upload request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return result;
}

export function createFolderImportSession(values) {
  return request('/sessions', { method: 'POST', body: values });
}

export function getFolderImportAccounts() {
  return request('/accounts');
}

export async function syncGitHubBooks({ forceRefresh = false, onProgress } = {}) {
  let status = await request('/sync-books', { method: 'POST', body: { forceRefresh } });
  if (!status.status) return status;

  while (status.status === 'running') {
    onProgress?.(status);
    await new Promise(resolve => window.setTimeout(resolve, 1500));
    status = await request('/sync-books/status');
  }

  onProgress?.(status);
  if (status.status === 'failed') {
    throw new Error(status.error || 'GitHub book sync failed.');
  }
  return status.result || status;
}

export async function uploadFolderImportFile({ sessionId, file, relativePath, onProgress }) {
  const sendAttempt = async forceRefresh => {
    const token = await getAccessToken(forceRefresh);
    const form = new FormData();
    form.append('relativePath', relativePath);
    form.append('file', file, file.name);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getBackendOrigin()}${ENDPOINT}/sessions/${encodeURIComponent(sessionId)}/files`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = event => {
        if (event.lengthComputable) onProgress?.(event.loaded, event.total);
      };
      xhr.onerror = () => reject(new Error('Network error while uploading a file.'));
      xhr.onload = () => {
        const result = JSON.parse(xhr.responseText || '{}');
        if (xhr.status === 401 && !forceRefresh) {
          resolve(sendAttempt(true));
          return;
        }
        if (xhr.status < 200 || xhr.status >= 300) {
          const error = new Error(result.error || `File upload failed (${xhr.status}).`);
          error.status = xhr.status;
          reject(error);
          return;
        }
        resolve(result);
      };
      xhr.send(form);
    });
  };

  return sendAttempt(false);
}

export function finalizeFolderImport(sessionId) {
  return request(`/sessions/${encodeURIComponent(sessionId)}/finalize`, { method: 'POST', body: {} });
}

export function updateFolderImportSession(sessionId, values) {
  return request(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'PATCH', body: values });
}

export function getFolderImportSession(sessionId) {
  return request(`/sessions/${encodeURIComponent(sessionId)}`);
}

export function cancelFolderImport(sessionId) {
  return request(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
}
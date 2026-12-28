import { APP_CONFIG } from '@/config/constants';
import { ApiClientError, apiRequest, attemptSessionRefresh } from '@/services/apiClient';
import type {
  BackendAttachmentRead,
  BackendDocumentSearchResponse,
  BackendDocumentSummary,
} from '@/types/api';

async function parseError(response: Response, fallback: string): Promise<ApiClientError> {
  let message = fallback;
  let code = `HTTP_${response.status}`;
  try {
    const json = (await response.json()) as { error?: { message?: string; code?: string } };
    if (json.error?.message) message = json.error.message;
    if (json.error?.code) code = json.error.code;
  } catch {
    // Non-JSON body
  }
  return new ApiClientError(message, response.status, code);
}

async function uploadMultipart<T>(path: string, file: File): Promise<T> {
  const send = () => {
    const form = new FormData();
    form.append('file', file);
    return fetch(`${APP_CONFIG.apiBaseUrl}${path}`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
  };
  let response = await send();
  if (response.status === 401 && (await attemptSessionRefresh())) {
    response = await send();
  }
  if (!response.ok) {
    throw await parseError(response, `Upload failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export function listDocuments(signal?: AbortSignal) {
  return apiRequest<BackendDocumentSummary[]>('/api/v1/documents', { signal });
}

export function uploadDocument(file: File) {
  return uploadMultipart<BackendDocumentSummary>('/api/v1/documents', file);
}

export async function deleteDocument(documentId: string): Promise<void> {
  const execute = () =>
    fetch(`${APP_CONFIG.apiBaseUrl}/api/v1/documents/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
  let response = await execute();
  if (response.status === 401 && (await attemptSessionRefresh())) {
    response = await execute();
  }
  if (!response.ok && response.status !== 204) {
    throw await parseError(response, `Failed to delete document (${response.status})`);
  }
}

export function searchDocuments(payload: {
  query: string;
  document_ids?: string[];
  top_k?: number;
}) {
  return apiRequest<BackendDocumentSearchResponse>('/api/v1/documents/search', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function uploadImageAttachment(file: File) {
  return uploadMultipart<BackendAttachmentRead>('/api/v1/attachments/image', file);
}

export async function deleteAttachment(attachmentId: string): Promise<void> {
  const execute = () =>
    fetch(`${APP_CONFIG.apiBaseUrl}/api/v1/attachments/${encodeURIComponent(attachmentId)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
  let response = await execute();
  if (response.status === 401 && (await attemptSessionRefresh())) {
    response = await execute();
  }
  if (!response.ok && response.status !== 204) {
    throw await parseError(response, `Failed to delete attachment (${response.status})`);
  }
}

export function resolveAttachmentUrl(relativePath: string): string {
  if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
    return relativePath;
  }
  return `${APP_CONFIG.apiBaseUrl}${relativePath}`;
}

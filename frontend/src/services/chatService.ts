import { APP_CONFIG } from '@/config/constants';
import {
  ApiClientError,
  apiRequest,
  attemptSessionRefresh,
} from '@/services/apiClient';
import type {
  BackendConversationRead,
  BackendConversationSummary,
  BackendMessageRead,
  BackendUserSettings,
  StreamDonePayload,
  StreamErrorPayload,
  StreamSourcesPayload,
  StreamStartPayload,
} from '@/types/api';

export interface StreamHandlers {
  onStart: (payload: StreamStartPayload) => void;
  onSources?: (payload: StreamSourcesPayload) => void;
  onDelta: (text: string) => void;
  onDone: (payload: StreamDonePayload) => void;
  onError: (payload: StreamErrorPayload) => void;
}

export function listConversations(query?: string, signal?: AbortSignal) {
  const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  return apiRequest<BackendConversationSummary[]>(`/api/v1/conversations${qs}`, { signal });
}

export function createConversation(payload: { title?: string; model_name?: string }) {
  return apiRequest<BackendConversationRead>('/api/v1/conversations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getConversation(conversationId: string, signal?: AbortSignal) {
  return apiRequest<BackendConversationRead>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
    { signal }
  );
}

export function updateConversation(
  conversationId: string,
  payload: { title?: string; model_name?: string; is_pinned?: boolean; is_archived?: boolean }
) {
  return apiRequest<BackendConversationSummary>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const execute = () =>
    fetch(
      `${APP_CONFIG.apiBaseUrl}/api/v1/conversations/${encodeURIComponent(conversationId)}`,
      { method: 'DELETE', credentials: 'include' }
    );
  let response = await execute();
  if (response.status === 401 && (await attemptSessionRefresh())) {
    response = await execute();
  }
  if (!response.ok && response.status !== 204) {
    throw new ApiClientError(`Failed to delete conversation (${response.status})`, response.status);
  }
}

export function fetchUserSettings(signal?: AbortSignal) {
  return apiRequest<BackendUserSettings>('/api/v1/settings', { signal });
}

export function patchUserSettings(payload: Partial<Omit<BackendUserSettings, 'updated_at'>>) {
  return apiRequest<BackendUserSettings>('/api/v1/settings', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function stopGenerationRequest(
  conversationId: string,
  messageId: string,
  partialContent?: string
) {
  return apiRequest<BackendMessageRead>(
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(
      messageId
    )}/stop`,
    {
      method: 'POST',
      body: JSON.stringify({ partial_content: partialContent }),
    }
  );
}

async function consumeSseStream(
  url: string,
  body: Record<string, unknown>,
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  const execute = () =>
    fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      signal,
    });

  let response = await execute();
  if (response.status === 401 && (await attemptSessionRefresh())) {
    response = await execute();
  }

  if (!response.ok) {
    let message = `Streaming request failed (${response.status})`;
    let code = `HTTP_${response.status}`;
    try {
      const json = (await response.json()) as { error?: { message?: string; code?: string } };
      if (json.error?.message) message = json.error.message;
      if (json.error?.code) code = json.error.code;
    } catch {
      // Ignore non-JSON bodies
    }
    throw new ApiClientError(message, response.status, code);
  }

  if (!response.body) {
    throw new ApiClientError('Empty streaming response body.', 500, 'EMPTY_STREAM');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    if (eventName === 'start') {
      handlers.onStart(parsed as StreamStartPayload);
    } else if (eventName === 'sources') {
      handlers.onSources?.(parsed as StreamSourcesPayload);
    } else if (eventName === 'delta') {
      const payload = parsed as { text?: string };
      if (typeof payload.text === 'string') {
        handlers.onDelta(payload.text);
      }
    } else if (eventName === 'done') {
      handlers.onDone(parsed as StreamDonePayload);
    } else if (eventName === 'error') {
      handlers.onError(parsed as StreamErrorPayload);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separatorIndex = buffer.indexOf('\n\n');
    while (separatorIndex !== -1) {
      const frame = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      if (frame.trim()) {
        dispatchFrame(frame);
      }
      separatorIndex = buffer.indexOf('\n\n');
    }
  }

  // Flush remaining bytes if any frame lacked trailing blank line
  buffer += decoder.decode();
  if (buffer.trim()) {
    dispatchFrame(buffer);
  }
}

export function streamConversationMessage(
  conversationId: string,
  payload: {
    content: string;
    model_name?: string;
    attachment_ids?: string[];
    document_ids?: string[];
    use_documents?: boolean;
  },
  signal: AbortSignal,
  handlers: StreamHandlers
) {
  const url = `${APP_CONFIG.apiBaseUrl}/api/v1/conversations/${encodeURIComponent(
    conversationId
  )}/messages/stream`;
  return consumeSseStream(url, payload, signal, handlers);
}

export function streamRegenerateMessage(
  conversationId: string,
  messageId: string,
  payload: { model_name?: string },
  signal: AbortSignal,
  handlers: StreamHandlers
) {
  const url = `${APP_CONFIG.apiBaseUrl}/api/v1/conversations/${encodeURIComponent(
    conversationId
  )}/messages/${encodeURIComponent(messageId)}/regenerate/stream`;
  return consumeSseStream(url, payload, signal, handlers);
}

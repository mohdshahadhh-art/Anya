import { APP_CONFIG } from '@/config/constants';
import type { ApiErrorEnvelope } from '@/types/api';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string | null;

  constructor(message: string, status: number, code = 'API_ERROR', requestId?: string | null) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

let inFlightRefresh: Promise<boolean> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export async function attemptSessionRefresh(): Promise<boolean> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(`${APP_CONFIG.apiBaseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  options?: { skipAuthRefresh?: boolean }
): Promise<T> {
  const url = `${APP_CONFIG.apiBaseUrl}${path}`;
  const isAuthEndpoint = path.startsWith('/api/v1/auth/');
  const execute = () =>
    fetch(url, {
      ...init,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });

  let response = await execute();

  if (
    response.status === 401 &&
    !options?.skipAuthRefresh &&
    !isAuthEndpoint
  ) {
    const refreshed = await attemptSessionRefresh();
    if (refreshed) {
      response = await execute();
    } else {
      sessionExpiredHandler?.();
    }
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code = `HTTP_${response.status}`;
    let requestId: string | null | undefined;
    try {
      const body = (await response.json()) as Partial<ApiErrorEnvelope>;
      if (body.error?.message) message = body.error.message;
      if (body.error?.code) code = body.error.code;
      requestId = body.request_id;
    } catch {
      // Non-JSON error body
    }
    throw new ApiClientError(message, response.status, code, requestId);
  }

  return (await response.json()) as T;
}

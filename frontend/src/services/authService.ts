import { apiRequest } from '@/services/apiClient';
import type { AuthResponse, BackendUserRead, StatusMessageResponse } from '@/types/api';

export function getMe(signal?: AbortSignal) {
  return apiRequest<BackendUserRead>('/api/v1/auth/me', { signal }, { skipAuthRefresh: true });
}

export function refreshSession() {
  return apiRequest<AuthResponse>('/api/v1/auth/refresh', { method: 'POST' }, { skipAuthRefresh: true });
}

export function registerUser(payload: {
  email: string;
  display_name: string;
  password: string;
}) {
  return apiRequest<AuthResponse>(
    '/api/v1/auth/register',
    { method: 'POST', body: JSON.stringify(payload) },
    { skipAuthRefresh: true }
  );
}

export function loginUser(payload: { email: string; password: string }) {
  return apiRequest<AuthResponse>(
    '/api/v1/auth/login',
    { method: 'POST', body: JSON.stringify(payload) },
    { skipAuthRefresh: true }
  );
}

export function logoutUser() {
  return apiRequest<StatusMessageResponse>(
    '/api/v1/auth/logout',
    { method: 'POST' },
    { skipAuthRefresh: true }
  );
}

export function logoutAllSessions() {
  return apiRequest<StatusMessageResponse>('/api/v1/auth/logout-all', { method: 'POST' });
}

export function verifyEmailToken(token: string) {
  return apiRequest<AuthResponse>(
    '/api/v1/auth/verify-email',
    { method: 'POST', body: JSON.stringify({ token }) },
    { skipAuthRefresh: true }
  );
}

export function resendVerificationEmail() {
  return apiRequest<StatusMessageResponse>('/api/v1/auth/resend-verification', { method: 'POST' });
}

export function forgotPassword(email: string) {
  return apiRequest<StatusMessageResponse>(
    '/api/v1/auth/forgot-password',
    { method: 'POST', body: JSON.stringify({ email }) },
    { skipAuthRefresh: true }
  );
}

export function resetPassword(payload: { token: string; new_password: string }) {
  return apiRequest<StatusMessageResponse>(
    '/api/v1/auth/reset-password',
    { method: 'POST', body: JSON.stringify(payload) },
    { skipAuthRefresh: true }
  );
}

export function updateProfile(display_name: string) {
  return apiRequest<BackendUserRead>('/api/v1/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify({ display_name }),
  });
}

export function changePassword(payload: { current_password: string; new_password: string }) {
  return apiRequest<StatusMessageResponse>('/api/v1/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

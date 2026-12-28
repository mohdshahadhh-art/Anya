import { apiRequest } from '@/services/apiClient';
import type { AdminOverviewResponse, AdminUserSummary } from '@/types/api';

export function fetchAdminOverview(signal?: AbortSignal) {
  return apiRequest<AdminOverviewResponse>('/api/v1/admin/overview', { signal });
}

export function fetchAdminUsers(signal?: AbortSignal) {
  return apiRequest<AdminUserSummary[]>('/api/v1/admin/users', { signal });
}

export function updateAdminUser(
  userId: string,
  payload: { role?: 'user' | 'admin'; is_active?: boolean }
) {
  return apiRequest<AdminUserSummary>(`/api/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

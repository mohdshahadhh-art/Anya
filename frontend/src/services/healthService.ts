import { apiRequest } from '@/services/apiClient';
import type { HealthResponse } from '@/types/api';

export async function fetchBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/v1/health', { signal });
}

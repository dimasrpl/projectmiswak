import { User } from 'firebase/auth';

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');
const productionApiBaseUrl = 'https://projectmiswak-dimasrpl-admin-api.onrender.com';

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export function apiUrl(path: string): string {
  const baseUrl = configuredApiBaseUrl || (import.meta.env.PROD ? productionApiBaseUrl : '');
  return `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function fetchAdminApi<T>(
  path: string,
  user: User,
  init: RequestInit = {},
  forceTokenRefresh = false,
): Promise<T> {
  const token = await user.getIdToken(forceTokenRefresh);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
  });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new AdminApiError(
      payload.error || `Permintaan backend gagal (${response.status}).`,
      response.status,
      'code' in payload && typeof payload.code === 'string' ? payload.code : undefined,
    );
  }
  return payload;
}

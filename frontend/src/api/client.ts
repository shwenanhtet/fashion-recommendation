const AUTH_TOKEN_STORAGE_KEY = 'pink_clover_access_token';

export function normalizeApiOrigin(rawOrigin?: string): string {
  const trimmed = (rawOrigin || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

const API_ORIGIN = normalizeApiOrigin(import.meta.env.VITE_API_BASE_URL);

export function getStoredAuthToken(): string | null {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearStoredAuthToken(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

type UnauthorizedHandler = () => void;

let onUnauthorized: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

export function buildApiUrl(path: string, params?: URLSearchParams): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const query = params?.toString();
  return `${API_ORIGIN}${normalizedPath}${query ? `?${query}` : ''}`;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function extractErrorMessage(response: Response): Promise<string> {
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text().catch(() => '');
  const trimmed = text.trim();

  if (
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html')
  ) {
    if (response.status >= 502 && response.status <= 504) {
      return `Backend service is unavailable (HTTP ${response.status}). Make sure the backend container is running and reachable.`;
    }
    return `Server returned an unexpected response (HTTP ${response.status}).`;
  }

  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as { detail?: unknown; message?: unknown };
      if (typeof parsed.detail === 'string' && parsed.detail) return parsed.detail;
      if (typeof parsed.message === 'string' && parsed.message) return parsed.message;
    } catch {
      return trimmed;
    }
  }
  return `Request failed (${response.status})`;
}

export interface ApiFetchOptions extends RequestInit {
  skipUnauthorizedRedirect?: boolean;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { skipUnauthorizedRedirect = false, headers, ...rest } = options;

  const requestHeaders = new Headers(headers);
  const token = getStoredAuthToken();
  if (token && !requestHeaders.has('Authorization')) {
    requestHeaders.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(buildApiUrl(path), {
    ...rest,
    headers: requestHeaders,
    credentials: 'include',
  });

  if (response.status === 401) {
    clearStoredAuthToken();
    if (!skipUnauthorizedRedirect) {
      onUnauthorized?.();
    }
    const detail = await extractErrorMessage(response);
    throw new ApiError(401, detail || 'Session expired. Please sign in again.');
  }

  if (!response.ok) {
    throw new ApiError(response.status, await extractErrorMessage(response));
  }

  return response.json() as Promise<T>;
}

export async function apiJson<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown,
  options: ApiFetchOptions = {},
): Promise<T> {
  return apiFetch<T>(path, {
    ...options,
    method,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

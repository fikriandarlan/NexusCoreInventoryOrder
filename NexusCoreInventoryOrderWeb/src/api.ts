const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8085/api/v1';

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  token?: string | null
): Promise<{ payload: T; cacheStatus?: string | null }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.message || 'Terjadi kesalahan pada server');
  }

  return {
    payload: json.data as T,
    cacheStatus: res.headers.get('X-Cache'),
  };
}

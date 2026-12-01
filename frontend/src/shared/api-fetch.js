const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export function apiUrl(path) {
  if (!path.startsWith('/api/v1/')) return path;
  return API_BASE_URL ? new URL(path, `${API_BASE_URL}/`).toString() : path;
}

export function apiFetch(path, init = {}) {
  const target = apiUrl(path);
  if (target === path) return fetch(path, init);
  return fetch(target, { ...init, credentials: init.credentials === 'omit' ? 'omit' : 'include' });
}

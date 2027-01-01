const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export const API_BASE_URL =
  RAW_API_BASE && /^https?:\/\//i.test(RAW_API_BASE) ? RAW_API_BASE : '';

/**
 * Resolves a backend API or uploaded-media path.
 * - On same-origin deployments (AI Studio / Render), returns the relative path unchanged.
 * - On GitHub Pages linked to a backend via VITE_API_BASE_URL, prefixes the backend origin.
 */
export function apiUrl(path: string): string {
  if (!API_BASE_URL || !path.startsWith('/api/')) {
    return path;
  }
  return `${API_BASE_URL}${path}`;
}

import { apiUrl } from './apiBase';

/**
 * Converts common cloud-sharing URLs (Google Drive, Dropbox, GitHub blob, Imgur)
 * into direct hotlinkable image URLs without downloading or embedding the image
 * into local storage / IndexedDB.
 */
export function normalizeExternalImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('assets/')
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    // Google Drive share links -> direct high-res thumbnail URL
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || parsed.searchParams.get('id');
      if (id) {
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`;
      }
    }

    // Dropbox share links -> direct raw image stream
    if (host === 'www.dropbox.com' || host === 'dropbox.com') {
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return parsed.toString();
    }

    // GitHub file blob links -> raw.githubusercontent.com direct image
    if (host === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 5 && parts[2] === 'blob') {
        const [owner, repo, , branch, ...rest] = parts;
        return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${rest.join('/')}`;
      }
    }

    // Imgur single-image page links -> direct i.imgur.com image
    if (host === 'imgur.com' || host === 'www.imgur.com') {
      const match = parsed.pathname.match(/^\/([A-Za-z0-9]{5,10})$/);
      if (match) {
        return `https://i.imgur.com/${match[1]}.jpg`;
      }
    }

    return trimmed;
  } catch {
    return trimmed;
  }
}

export interface ImageUrlDiagnosis {
  level: 'ok' | 'warn';
  message: string;
}

/**
 * Checks pasted external URLs for links that are web pages (e.g. ChatGPT share
 * links) or temporary signed OpenAI URLs that expire over time.
 */
export function diagnoseImageUrl(raw: string): ImageUrlDiagnosis | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('/assets/') || trimmed.startsWith('assets/')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    if (host === 'chatgpt.com' || host === 'chat.openai.com') {
      return {
        level: 'warn',
        message:
          'Link halaman share ChatGPT bukan file gambar langsung sehingga browser tidak bisa menampilkannya otomatis. Klik kanan gambar di ChatGPT → pilih "Salin gambar" lalu tekan Ctrl+V di kotak ini (tanpa download), atau pilih "Salin alamat gambar".',
      };
    }

    if (
      host.endsWith('oaiusercontent.com') ||
      host.endsWith('oaidalleapiprodscus.blob.core.windows.net')
    ) {
      return {
        level: 'warn',
        message:
          'Link gambar langsung dari ChatGPT ini bisa tampil sekarang, namun biasanya kedaluwarsa dalam beberapa jam. Agar permanen, klik kanan gambar → "Salin gambar" lalu tekan Ctrl+V di sini atau simpan ke Google Drive.',
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves any stored image URL for rendering inside <img> tags:
 * - External http/https URLs render directly (zero local storage usage)
 * - /assets/... paths are prefixed with Vite BASE_URL so GitHub Pages
 *   subpaths (/https-aksaraid/) and root deployments both work identically
 */
export function resolveImageUrl(raw: string | undefined): string {
  if (!raw) return '';
  const normalized = normalizeExternalImageUrl(raw);
  if (normalized.startsWith('/api/')) {
    return apiUrl(normalized);
  }
  if (normalized.startsWith('/assets/')) {
    return `${import.meta.env.BASE_URL}${normalized.slice(1)}`;
  }
  if (normalized.startsWith('assets/')) {
    return `${import.meta.env.BASE_URL}${normalized}`;
  }
  return normalized;
}

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file gambar.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memproses file gambar.'));
    img.src = src;
  });
}

/**
 * Reads an uploaded image of any file size (no MB limit check) and gently
 * optimizes oversized static images using canvas so they load fast and fit
 * cleanly in both browser storage and JSON store backups.
 */
export async function processUploadedImage(
  file: File,
  maxDimension = 1400,
  quality = 0.84
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Format gambar harus PNG, JPG, WebP, atau GIF.');
  }

  const rawDataUrl = await readAsDataUrl(file);

  // Preserve animated GIFs untouched and skip canvas work for small images
  if (file.type === 'image/gif' || file.size <= 1.5 * 1024 * 1024) {
    return rawDataUrl;
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      return rawDataUrl;
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return rawDataUrl;
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const optimized = canvas.toDataURL(outputMime, quality);
    if (optimized && optimized.startsWith('data:image/')) {
      return optimized;
    }
    return rawDataUrl;
  } catch {
    return rawDataUrl;
  }
}

/**
 * Ensures inline base64 data URLs fit comfortably inside Firestore's per-field
 * and 1 MB document size limits. External URLs and asset paths pass through unchanged.
 */
export async function compressDataUrlForFirestore(
  input: string,
  maxBytes = 620_000
): Promise<string> {
  const trimmed = input.trim();
  if (!trimmed.startsWith('data:image/') || trimmed.length <= maxBytes) {
    return trimmed;
  }
  // Preserve GIF only if already small enough
  if (trimmed.startsWith('data:image/gif')) {
    if (trimmed.length > maxBytes) {
      throw new Error(
        'File GIF terlalu besar untuk disimpan langsung ke database. Gunakan link URL langsung (Google Drive/Imgur) atau format JPG/PNG/WebP.'
      );
    }
    return trimmed;
  }

  try {
    const img = await loadImageElement(trimmed);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return trimmed;

    let maxDim = 1100;
    let quality = 0.78;

    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, maxDim / Math.max(width, height));
      const tw = Math.max(1, Math.round(width * scale));
      const th = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, tw, th);
      const out = canvas.toDataURL('image/webp', quality);
      if (out && out.startsWith('data:image/') && out.length <= maxBytes) {
        return out;
      }
      const outJpg = canvas.toDataURL('image/jpeg', quality);
      if (outJpg && outJpg.startsWith('data:image/') && outJpg.length <= maxBytes) {
        return outJpg;
      }
      maxDim = Math.round(maxDim * 0.78);
      quality = Math.max(0.45, quality - 0.1);
    }
  } catch {
    // Fall through to validation message below
  }

  throw new Error(
    'Gambar terlalu besar untuk disimpan langsung di database. Coba tempel link gambar langsung (HTTPS / Google Drive / Imgur).'
  );
}


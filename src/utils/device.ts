const DEVICE_ID_KEY = 'aksara_device_id_v1';

let memoryDeviceId: string | null = null;

function generateRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * Returns a stable anonymous device token stored on this browser so customers
 * can view their own "Pesanan Saya" history without signing in.
 */
export function getOrCreateDeviceId(): string {
  if (memoryDeviceId) return memoryDeviceId;
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{16,128}$/.test(existing)) {
      memoryDeviceId = existing;
      return existing;
    }
    const created = generateRandomId();
    localStorage.setItem(DEVICE_ID_KEY, created);
    memoryDeviceId = created;
    return created;
  } catch {
    const ephemeral = generateRandomId();
    memoryDeviceId = ephemeral;
    return ephemeral;
  }
}

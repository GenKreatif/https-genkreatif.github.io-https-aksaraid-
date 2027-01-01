/**
 * Converts server/network errors into short, friendly Bahasa Indonesia messages.
 */
export function extractFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    const msg = err.message.trim();
    if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.';
    }
    return msg;
  }
  return fallback;
}

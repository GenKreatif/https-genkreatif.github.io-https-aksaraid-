import type {
  AdminReviewEntry,
  AuthStatusPayload,
  EventItem,
  FaqItem,
  LegalDocs,
  OrderStatus,
  PaymentMethod,
  PortfolioItem,
  Product,
  PublicOrderLookup,
  SavedOrder,
  StorefrontPayload,
  StoreSettings,
} from '../types';
import { apiUrl } from './apiBase';
import { getOrCreateDeviceId } from './device';
import { isStaticModeEnv, staticApi } from './staticStore';

const STOREFRONT_CACHE_KEY = 'aksara_storefront_cache_v2';
const ORDERS_POLL_INTERVAL_MS = 15_000;

let memoryStorefrontCache: StorefrontPayload | null = null;

function writeStorefrontCache(payload: StorefrontPayload): void {
  memoryStorefrontCache = payload;
  try {
    localStorage.setItem(STOREFRONT_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota issues; in-memory cache stays active
  }
}

export function getCachedStorefront(): StorefrontPayload | null {
  if (memoryStorefrontCache) return memoryStorefrontCache;
  try {
    const raw = localStorage.getItem(STOREFRONT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StorefrontPayload;
    if (parsed && Array.isArray(parsed.products)) {
      memoryStorefrontCache = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function normalizeOrderCode(raw: string): string {
  const compact = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const withPrefix = compact.match(/^AKS(\d{6})(\d{4})$/);
  if (withPrefix) {
    return `AKS-${withPrefix[1]}-${withPrefix[2]}`;
  }
  const digitsOnly = compact.match(/^(\d{6})(\d{4})$/);
  if (digitsOnly) {
    return `AKS-${digitsOnly[1]}-${digitsOnly[2]}`;
  }
  return raw.trim().toUpperCase();
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(apiUrl(url), { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (contentType.includes('application/json')) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error || `Permintaan gagal (${res.status}).`);
    }
    throw new Error(`Server mengembalikan status ${res.status}.`);
  }
  return (await res.json()) as T;
}

export async function fetchStorefront(): Promise<StorefrontPayload> {
  if (isStaticModeEnv()) {
    const data = await staticApi.fetchStorefront();
    writeStorefrontCache(data);
    return data;
  }
  try {
    const data = await apiRequest<StorefrontPayload>('/api/storefront', {
      cache: 'no-store',
    });
    writeStorefrontCache(data);
    return data;
  } catch {
    // Graceful fallback when hosted on a static platform (e.g., GitHub Pages)
    // without an Express server or VITE_STATIC_MODE=true configured.
    const data = await staticApi.fetchStorefront();
    writeStorefrontCache(data);
    return data;
  }
}

export async function lookupOrderStatus(code: string): Promise<PublicOrderLookup> {
  const normalized = normalizeOrderCode(code);
  if (isStaticModeEnv()) {
    return staticApi.lookupOrderStatus(normalized);
  }
  return apiRequest<PublicOrderLookup>(`/api/orders/${encodeURIComponent(normalized)}`);
}

export async function fetchMyOrders(): Promise<SavedOrder[]> {
  if (isStaticModeEnv()) {
    return staticApi.fetchMyOrders();
  }
  const deviceId = getOrCreateDeviceId();
  const res = await apiRequest<{ orders: SavedOrder[] }>('/api/my-orders', {
    headers: { 'X-Device-Id': deviceId },
    cache: 'no-store',
  });
  return res.orders;
}

export function subscribeMyOrders(
  onOrders: (orders: SavedOrder[]) => void,
  onError: (err: unknown) => void
): () => void {
  let cancelled = false;

  const load = async () => {
    try {
      const list = await fetchMyOrders();
      if (!cancelled) onOrders(list);
    } catch (err) {
      if (!cancelled) onError(err);
    }
  };

  void load();
  if (isStaticModeEnv()) {
    return () => {
      cancelled = true;
    };
  }

  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void load();
    }
  }, ORDERS_POLL_INTERVAL_MS);

  return () => {
    cancelled = true;
    window.clearInterval(timer);
  };
}

export function subscribeAdminOrders(
  token: string,
  onOrders: (orders: SavedOrder[]) => void,
  onError: (err: unknown) => void
): () => void {
  let cancelled = false;

  const load = async () => {
    try {
      const res = await fetchAdminOrders(token);
      if (!cancelled) onOrders(res.orders);
    } catch (err) {
      if (!cancelled) onError(err);
    }
  };

  void load();
  if (isStaticModeEnv()) {
    return () => {
      cancelled = true;
    };
  }

  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void load();
    }
  }, ORDERS_POLL_INTERVAL_MS);

  return () => {
    cancelled = true;
    window.clearInterval(timer);
  };
}

export async function submitServerOrder(payload: {
  items: { productId: string; quantity: number; note: string }[];
  customerName: string;
  customerPhone: string;
  deadline: string;
  paymentMethod: PaymentMethod;
  notes: string;
}): Promise<SavedOrder> {
  if (isStaticModeEnv()) {
    return staticApi.submitOrder(payload);
  }
  const deviceId = getOrCreateDeviceId();
  return apiRequest<SavedOrder>('/api/orders', {
    method: 'POST',
    headers: { 'X-Device-Id': deviceId },
    body: JSON.stringify(payload),
  });
}

export async function fetchAuthStatus(token: string | null): Promise<AuthStatusPayload> {
  if (isStaticModeEnv()) {
    return staticApi.fetchAuthStatus(token);
  }
  return apiRequest<AuthStatusPayload>('/api/auth/status', { cache: 'no-store' }, token);
}

export async function setupAdminPassword(password: string): Promise<{ token: string }> {
  if (isStaticModeEnv()) {
    return staticApi.setupAdminPassword(password);
  }
  return apiRequest<{ token: string }>('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function loginAdmin(password: string): Promise<{ token: string }> {
  if (isStaticModeEnv()) {
    return staticApi.loginAdmin(password);
  }
  return apiRequest<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function logoutAdmin(token: string): Promise<{ ok: boolean }> {
  if (isStaticModeEnv()) {
    return staticApi.logoutAdmin();
  }
  return apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export async function updateStoreSettings(
  token: string,
  settings: StoreSettings
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.updateStoreSettings(token, settings)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/settings',
        { method: 'PUT', body: JSON.stringify(settings) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function updateContentDocs(
  token: string,
  payload: { faqs: FaqItem[]; legal: LegalDocs }
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.updateContentDocs(token, payload)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/content',
        { method: 'PUT', body: JSON.stringify(payload) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function createPortfolioItem(
  token: string,
  item: Omit<PortfolioItem, 'id'>
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.createPortfolioItem(token, item)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/portfolio',
        { method: 'POST', body: JSON.stringify(item) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function deletePortfolioItem(
  token: string,
  id: string
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.deletePortfolioItem(token, id)
    : await apiRequest<StorefrontPayload>(
        `/api/admin/portfolio/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function createCategory(
  token: string,
  name: string
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.createCategory(token, name)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/categories',
        { method: 'POST', body: JSON.stringify({ name }) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function deleteCategory(
  token: string,
  name: string
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.deleteCategory(token, name)
    : await apiRequest<StorefrontPayload>(
        `/api/admin/categories/${encodeURIComponent(name)}`,
        { method: 'DELETE' },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function createProduct(
  token: string,
  product: Omit<Product, 'id'>
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.createProduct(token, product)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/products',
        { method: 'POST', body: JSON.stringify(product) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function updateProduct(
  token: string,
  id: string,
  product: Omit<Product, 'id'>
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.updateProduct(token, id, product)
    : await apiRequest<StorefrontPayload>(
        `/api/admin/products/${encodeURIComponent(id)}`,
        { method: 'PUT', body: JSON.stringify(product) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function deleteProduct(
  token: string,
  id: string
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.deleteProduct(token, id)
    : await apiRequest<StorefrontPayload>(
        `/api/admin/products/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function resetCatalog(token: string): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.resetCatalog(token)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/catalog/reset',
        { method: 'POST' },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function fetchAdminOrders(
  token: string
): Promise<{ orders: SavedOrder[] }> {
  if (isStaticModeEnv()) {
    return staticApi.fetchAdminOrders(token);
  }
  return apiRequest<{ orders: SavedOrder[] }>(
    '/api/admin/orders',
    { cache: 'no-store' },
    token
  );
}

export async function updateOrderStatus(
  token: string,
  code: string,
  status: OrderStatus
): Promise<{ orders: SavedOrder[] }> {
  if (isStaticModeEnv()) {
    return staticApi.updateOrderStatus(token, code, status);
  }
  return apiRequest<{ orders: SavedOrder[] }>(
    `/api/admin/orders/${encodeURIComponent(code)}`,
    { method: 'PATCH', body: JSON.stringify({ status }) },
    token
  );
}

export async function confirmAllQueuedOrders(
  token: string
): Promise<{ confirmedCount: number; orders: SavedOrder[] }> {
  if (isStaticModeEnv()) {
    return staticApi.confirmAllQueuedOrders(token);
  }
  return apiRequest<{ confirmedCount: number; orders: SavedOrder[] }>(
    '/api/admin/orders/confirm-all',
    { method: 'POST' },
    token
  );
}

export async function exportStoreBackup(token: string): Promise<Blob> {
  if (isStaticModeEnv()) {
    return staticApi.exportStoreBackup(token);
  }
  const res = await fetch(apiUrl('/api/admin/export'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Gagal mengunduh file backup dari server.');
  }
  return res.blob();
}

export async function importStoreBackup(
  token: string,
  payload: unknown
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.importStoreBackup(token, payload)
    : await apiRequest<StorefrontPayload>(
        '/api/admin/import',
        { method: 'POST', body: JSON.stringify(payload) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export async function recordProductOrderClick(
  productId: string
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.recordOrderClick(productId)
    : await apiRequest<StorefrontPayload>(
        `/api/products/${encodeURIComponent(productId)}/order-click`,
        { method: 'POST' }
      );
  writeStorefrontCache(next);
  return next;
}

export async function submitProductReview(
  productId: string,
  payload: {
    authorName: string;
    rating: number;
    comment: string;
    imageUrl?: string;
  }
): Promise<{ store: StorefrontPayload; pendingModeration: boolean }> {
  const res = isStaticModeEnv()
    ? await staticApi.submitProductReview(productId, payload)
    : await apiRequest<{ store: StorefrontPayload; pendingModeration: boolean }>(
        `/api/products/${encodeURIComponent(productId)}/reviews`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
  writeStorefrontCache(res.store);
  return res;
}

export async function fetchAdminReviews(
  token: string
): Promise<{ reviews: AdminReviewEntry[] }> {
  if (isStaticModeEnv()) {
    return staticApi.fetchAdminReviews(token);
  }
  return apiRequest<{ reviews: AdminReviewEntry[] }>(
    '/api/admin/reviews',
    { cache: 'no-store' },
    token
  );
}

export async function updateReviewApproval(
  token: string,
  productId: string,
  reviewId: string,
  approved: boolean
): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
  const res = isStaticModeEnv()
    ? await staticApi.updateReviewApproval(token, productId, reviewId, approved)
    : await apiRequest<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }>(
        `/api/admin/reviews/${encodeURIComponent(productId)}/${encodeURIComponent(reviewId)}`,
        { method: 'PATCH', body: JSON.stringify({ approved }) },
        token
      );
  writeStorefrontCache(res.store);
  return res;
}

export async function deleteProductReview(
  token: string,
  productId: string,
  reviewId: string
): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
  const res = isStaticModeEnv()
    ? await staticApi.deleteProductReview(token, productId, reviewId)
    : await apiRequest<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }>(
        `/api/admin/reviews/${encodeURIComponent(productId)}/${encodeURIComponent(reviewId)}`,
        { method: 'DELETE' },
        token
      );
  writeStorefrontCache(res.store);
  return res;
}

export async function updateProductImage(
  token: string,
  productId: string,
  imageUrl: string
): Promise<StorefrontPayload> {
  const next = isStaticModeEnv()
    ? await staticApi.updateProductImage(token, productId, imageUrl)
    : await apiRequest<StorefrontPayload>(
        `/api/admin/products/${encodeURIComponent(productId)}/image`,
        { method: 'PATCH', body: JSON.stringify({ imageUrl }) },
        token
      );
  writeStorefrontCache(next);
  return next;
}

export interface EventUploadProgress {
  loaded: number;
  total: number;
  percent: number;
}

export interface EventUploadResult {
  mediaUrl: string;
  mediaType: 'image' | 'video';
  fileSize: number;
}

export function uploadEventMedia(
  token: string,
  file: File,
  onProgress?: (progress: EventUploadProgress) => void
): Promise<EventUploadResult> {
  if (isStaticModeEnv()) {
    return Promise.reject(
      new Error(
        'Unggah file gambar/video langsung hanya tersedia saat dijalankan di server Node (bukan GitHub Pages statis). Gunakan tautan URL https:// sebagai alternatif.'
      )
    );
  }

  return new Promise<EventUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl('/api/admin/events/upload'), true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));

    xhr.upload.onprogress = (evt) => {
      if (!onProgress) return;
      const total = evt.lengthComputable ? evt.total : file.size;
      const loaded = evt.loaded;
      const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      onProgress({ loaded, total, percent });
    };

    xhr.onload = () => {
      let body: Record<string, unknown> | null = null;
      try {
        body = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && body && typeof body.mediaUrl === 'string') {
        resolve({
          mediaUrl: body.mediaUrl,
          mediaType: body.mediaType === 'video' ? 'video' : 'image',
          fileSize: Number(body.fileSize) || file.size,
        });
        return;
      }
      const errMsg =
        body && typeof body.error === 'string'
          ? body.error
          : `Gagal mengunggah file media (${xhr.status}).`;
      reject(new Error(errMsg));
    };

    xhr.onerror = () => {
      reject(new Error('Koneksi terputus saat mengunggah file media.'));
    };

    xhr.onabort = () => {
      reject(new Error('Unggahan dibatalkan.'));
    };

    xhr.send(file);
  });
}

export async function fetchAdminEvents(
  token: string
): Promise<{ events: EventItem[] }> {
  if (isStaticModeEnv()) {
    return staticApi.fetchAdminEvents(token);
  }
  return apiRequest<{ events: EventItem[] }>(
    '/api/admin/events',
    { cache: 'no-store' },
    token
  );
}

export async function createEventItem(
  token: string,
  item: Omit<EventItem, 'id' | 'createdAt'>
): Promise<{ events: EventItem[]; store: StorefrontPayload }> {
  const res = isStaticModeEnv()
    ? await staticApi.createEventItem(token, item)
    : await apiRequest<{ events: EventItem[]; store: StorefrontPayload }>(
        '/api/admin/events',
        { method: 'POST', body: JSON.stringify(item) },
        token
      );
  writeStorefrontCache(res.store);
  return res;
}

export async function updateEventItem(
  token: string,
  id: string,
  patch: Partial<Omit<EventItem, 'id' | 'createdAt'>>
): Promise<{ events: EventItem[]; store: StorefrontPayload }> {
  const res = isStaticModeEnv()
    ? await staticApi.updateEventItem(token, id, patch)
    : await apiRequest<{ events: EventItem[]; store: StorefrontPayload }>(
        `/api/admin/events/${encodeURIComponent(id)}`,
        { method: 'PATCH', body: JSON.stringify(patch) },
        token
      );
  writeStorefrontCache(res.store);
  return res;
}

export async function deleteEventItem(
  token: string,
  id: string
): Promise<{ events: EventItem[]; store: StorefrontPayload }> {
  const res = isStaticModeEnv()
    ? await staticApi.deleteEventItem(token, id)
    : await apiRequest<{ events: EventItem[]; store: StorefrontPayload }>(
        `/api/admin/events/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        token
      );
  writeStorefrontCache(res.store);
  return res;
}

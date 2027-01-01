import {
  DEFAULT_CATEGORIES,
  DEFAULT_EVENTS,
  DEFAULT_FAQS,
  DEFAULT_LEGAL,
  DEFAULT_PORTFOLIO,
  DEFAULT_SETTINGS,
  INITIAL_PRODUCTS,
} from '../data/catalog';
import type {
  AdminReviewEntry,
  AuthStatusPayload,
  CartItem,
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
import { idbGet, idbSet, requestPersistentStorage } from './indexedDb';
import { computeOrderTotals, sanitizeStoreDiscount } from './discount';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  generateOrderCode,
} from './whatsapp';

const KEYS = {
  store: 'aksara_static_store_v2',
  seedSig: 'aksara_static_seed_sig_v1',
  orders: 'aksara_static_orders_v1',
  adminHash: 'aksara_static_admin_hash_v1',
};

let activeStaticToken: string | null = null;
let loadedRemoteSeed: StorefrontPayload | null = null;
let cachedStore: StorefrontPayload | null = null;
let cachedOrders: SavedOrder[] | null = null;
let cachedAdminHash: string | null = null;
let hydratedFromStorage = false;
let hydratePromise: Promise<void> | null = null;
let checkedRemoteSeedThisLoad = false;

function computeSimpleSignature(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}

async function readSavedSeedSig(): Promise<string | null> {
  const idbSig = await idbGet<string>(KEYS.seedSig);
  if (typeof idbSig === 'string' && idbSig) return idbSig;
  try {
    return localStorage.getItem(KEYS.seedSig);
  } catch {
    return null;
  }
}

async function writeSavedSeedSig(sig: string): Promise<void> {
  const ok = await idbSet(KEYS.seedSig, sig);
  if (!ok) {
    try {
      localStorage.setItem(KEYS.seedSig, sig);
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function isStaticModeEnv(): boolean {
  return import.meta.env.VITE_STATIC_MODE === 'true';
}

function defaultStoreData(): StorefrontPayload {
  return {
    settings: { ...DEFAULT_SETTINGS },
    categories: [...DEFAULT_CATEGORIES],
    products: INITIAL_PRODUCTS.map((p) => ({
      ...p,
      deliverables: [...p.deliverables],
      reviews: (p.reviews ?? []).map((r) => ({ ...r })),
    })),
    portfolio: DEFAULT_PORTFOLIO.map((i) => ({ ...i })),
    faqs: DEFAULT_FAQS.map((f) => ({ ...f })),
    legal: { ...DEFAULT_LEGAL },
    events: DEFAULT_EVENTS.map((e) => ({ ...e })),
  };
}

function mergeWithDefaults(parsed: Partial<StorefrontPayload>): StorefrontPayload {
  const base = defaultStoreData();
  return {
    settings: { ...base.settings, ...(parsed.settings ?? {}) },
    categories:
      Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : base.categories,
    products: Array.isArray(parsed.products) ? parsed.products : base.products,
    portfolio: Array.isArray(parsed.portfolio) ? parsed.portfolio : base.portfolio,
    faqs: Array.isArray(parsed.faqs) ? parsed.faqs : base.faqs,
    legal: { ...base.legal, ...(parsed.legal ?? {}) },
    events: Array.isArray(parsed.events) ? parsed.events : base.events,
  };
}

function readLegacyLocalStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Hydrates in-memory caches from IndexedDB (large capacity, hundreds of MB to
 * several GB depending on disk space), transparently migrating any existing
 * localStorage edits without ever erasing or overwriting user data.
 */
async function ensureHydrated(): Promise<void> {
  if (hydratedFromStorage) return;
  if (hydratePromise) return hydratePromise;

  hydratePromise = (async () => {
    void requestPersistentStorage();

    // 1. Storefront catalog (IndexedDB -> legacy localStorage -> null)
    const idbStore = await idbGet<Partial<StorefrontPayload>>(KEYS.store);
    if (idbStore && typeof idbStore === 'object') {
      cachedStore = mergeWithDefaults(idbStore);
    } else {
      const legacyStore = readLegacyLocalStorage<Partial<StorefrontPayload>>(KEYS.store);
      if (legacyStore && typeof legacyStore === 'object') {
        cachedStore = mergeWithDefaults(legacyStore);
        await idbSet(KEYS.store, cachedStore);
      }
    }

    // 2. Orders history
    const idbOrders = await idbGet<SavedOrder[]>(KEYS.orders);
    if (Array.isArray(idbOrders)) {
      cachedOrders = idbOrders;
    } else {
      const legacyOrders = readLegacyLocalStorage<SavedOrder[]>(KEYS.orders);
      if (Array.isArray(legacyOrders)) {
        cachedOrders = legacyOrders;
        await idbSet(KEYS.orders, cachedOrders);
      } else {
        cachedOrders = [];
      }
    }

    // 3. Admin passcode hash
    const idbHash = await idbGet<string>(KEYS.adminHash);
    if (typeof idbHash === 'string' && idbHash) {
      cachedAdminHash = idbHash;
    } else {
      try {
        const legacyHash = localStorage.getItem(KEYS.adminHash);
        if (legacyHash) {
          cachedAdminHash = legacyHash;
          await idbSet(KEYS.adminHash, legacyHash);
        }
      } catch {
        // Ignore storage read failure
      }
    }

    hydratedFromStorage = true;
  })();

  return hydratePromise;
}

async function persistStore(store: StorefrontPayload): Promise<void> {
  cachedStore = store;
  loadedRemoteSeed = store;
  const saved = await idbSet(KEYS.store, store);
  if (!saved) {
    // Fallback strictly when IndexedDB is unavailable (e.g., restricted private mode)
    localStorage.setItem(KEYS.store, JSON.stringify(store));
  }
}

async function persistOrders(orders: SavedOrder[]): Promise<void> {
  cachedOrders = orders;
  const saved = await idbSet(KEYS.orders, orders);
  if (!saved) {
    localStorage.setItem(KEYS.orders, JSON.stringify(orders));
  }
}

async function persistAdminHash(hash: string): Promise<void> {
  cachedAdminHash = hash;
  const saved = await idbSet(KEYS.adminHash, hash);
  if (!saved) {
    localStorage.setItem(KEYS.adminHash, hash);
  }
}

function getEffectiveStore(): StorefrontPayload {
  return cachedStore ?? loadedRemoteSeed ?? defaultStoreData();
}

function toPublicStorefront(store: StorefrontPayload): StorefrontPayload {
  return {
    ...store,
    products: store.products.map((p) => ({
      ...p,
      reviews: (p.reviews ?? []).filter((r) => r.approved !== false),
    })),
    events: (store.events ?? []).filter((e) => e.active !== false),
  };
}

function maskCustomerName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Pelanggan';
  return parts
    .map((part) => {
      if (part.length <= 2) return `${part[0] ?? ''}*`;
      return `${part.slice(0, 2)}${'*'.repeat(Math.min(4, part.length - 2))}`;
    })
    .join(' ');
}

function makeSlugId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

async function sha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(`aksara-static:${text}`);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function assertAuth(token: string | null): void {
  if (!token || token !== activeStaticToken) {
    throw new Error('Sesi admin tidak aktif. Silakan login kembali.');
  }
}

function collectAdminReviews(store: StorefrontPayload): AdminReviewEntry[] {
  const all: AdminReviewEntry[] = [];
  for (const product of store.products) {
    for (const review of product.reviews ?? []) {
      all.push({
        ...review,
        approved: review.approved !== false,
        productId: product.id,
        productName: product.name,
      });
    }
  }
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const staticApi = {
  async fetchStorefront(): Promise<StorefrontPayload> {
    await ensureHydrated();

    // Check newly deployed store.json once per page load so uploading a new ZIP
    // to GitHub Pages immediately updates visitors even if older data was cached.
    if (!checkedRemoteSeedThisLoad) {
      checkedRemoteSeedThisLoad = true;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}store.json`, {
          cache: 'no-store',
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const rawText = await res.text();
          const remoteSig = computeSimpleSignature(rawText);
          const savedSig = await readSavedSeedSig();
          const remote = JSON.parse(rawText) as Partial<StorefrontPayload>;
          const mergedRemote = mergeWithDefaults(remote);
          loadedRemoteSeed = mergedRemote;

          if (!cachedStore || savedSig !== remoteSig) {
            await persistStore(mergedRemote);
            await writeSavedSeedSig(remoteSig);
            return toPublicStorefront(mergedRemote);
          }
        }
      } catch {
        // Fall back to cached or bundled defaults below
      }
    }

    if (cachedStore) {
      return toPublicStorefront(cachedStore);
    }
    if (loadedRemoteSeed) {
      return toPublicStorefront(loadedRemoteSeed);
    }

    return toPublicStorefront(defaultStoreData());
  },

  async lookupOrderStatus(code: string): Promise<PublicOrderLookup> {
    await ensureHydrated();
    const normalized = code.trim().toUpperCase();
    if (!/^AKS-\d{6}-\d{4}$/.test(normalized)) {
      throw new Error('Format kode pesanan tidak valid. Contoh: AKS-261230-1234.');
    }
    const found = (cachedOrders ?? []).find((o) => o.code === normalized);
    if (!found) {
      throw new Error('Kode pesanan tidak ditemukan di browser ini.');
    }
    return {
      code: found.code,
      createdAt: found.createdAt,
      status: found.status,
      customerDisplay: maskCustomerName(found.customerName),
      paymentMethod: found.paymentMethod,
      deadline: found.deadline || 'Fleksibel / Konsultasi dulu',
      total: found.total,
      items: found.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        subtotal: item.subtotal,
      })),
    };
  },

  async submitOrder(payload: {
    items: { productId: string; quantity: number; note: string }[];
    customerName: string;
    customerPhone: string;
    deadline: string;
    paymentMethod: PaymentMethod;
    notes: string;
  }): Promise<SavedOrder> {
    await ensureHydrated();
    const store = getEffectiveStore();
    if (!payload.customerName.trim()) {
      throw new Error('Nama pemesan wajib diisi.');
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('Keranjang pesanan masih kosong.');
    }

    const cartItems: CartItem[] = [];

    for (const reqItem of payload.items) {
      const product = store.products.find((p) => p.id === reqItem.productId);
      if (!product) {
        throw new Error('Salah satu paket di keranjang sudah tidak tersedia.');
      }
      if (!product.inStock) {
        throw new Error(`Paket "${product.name}" sedang habis.`);
      }
      const qty = Math.max(1, Math.round(Number(reqItem.quantity) || 1));
      cartItems.push({ product, quantity: qty, note: reqItem.note.trim() });
    }

    const priced = computeOrderTotals(cartItems, store.settings.discount);
    const savedItems: SavedOrder['items'] = priced.lines.map((line) => ({
      productId: line.product.id,
      name: line.product.name,
      quantity: line.quantity,
      unitPrice: line.finalUnit,
      ...(line.finalUnit < line.originalUnit ? { originalUnitPrice: line.originalUnit } : {}),
      subtotal: line.finalSubtotal,
      note: line.note || undefined,
    }));

    const orderCode = generateOrderCode();
    const message = buildWhatsAppOrderMessage({
      settings: store.settings,
      items: cartItems,
      customer: {
        name: payload.customerName.trim(),
        phone: payload.customerPhone.trim(),
        deadline: payload.deadline.trim(),
        paymentMethod: payload.paymentMethod,
        notes: payload.notes.trim(),
      },
      orderCode,
    });
    const order: SavedOrder = {
      code: orderCode,
      createdAt: new Date().toISOString(),
      items: savedItems,
      ...(priced.discountAmount > 0
        ? {
            subtotal: priced.subtotal,
            discountLabel: priced.discountLabel || 'Promo',
            discountAmount: priced.discountAmount,
          }
        : {}),
      total: priced.total,
      customerName: payload.customerName.trim(),
      customerPhone: payload.customerPhone.trim() || undefined,
      deadline: payload.deadline.trim() || undefined,
      notes: payload.notes.trim() || undefined,
      paymentMethod: payload.paymentMethod,
      status: 'Dalam Antrian',
      message,
      waUrl: buildWhatsAppUrl(store.settings.whatsappNumber, message),
    };

    const incrementedProducts = store.products.map((p) => {
      const matched = savedItems.find((item) => item.productId === p.id);
      if (!matched) return p;
      return { ...p, orderCount: (p.orderCount ?? 0) + matched.quantity };
    });
    await persistStore({ ...store, products: incrementedProducts });

    await persistOrders([order, ...(cachedOrders ?? [])]);
    return order;
  },

  async recordOrderClick(productId: string): Promise<StorefrontPayload> {
    await ensureHydrated();
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      products: store.products.map((p) =>
        p.id === productId ? { ...p, orderCount: (p.orderCount ?? 0) + 1 } : p
      ),
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async fetchAuthStatus(token: string | null): Promise<AuthStatusPayload> {
    await ensureHydrated();
    return {
      setupRequired: !cachedAdminHash,
      envOverride: false,
      authenticated: Boolean(token && token === activeStaticToken),
    };
  },

  async setupAdminPassword(password: string): Promise<{ token: string }> {
    await ensureHydrated();
    if (cachedAdminHash) {
      throw new Error('Password admin lokal sudah diatur. Silakan login.');
    }
    if (password.trim().length < 6) {
      throw new Error('Password admin minimal 6 karakter.');
    }
    const hash = await sha256Hex(password.trim());
    await persistAdminHash(hash);
    activeStaticToken = `static-${makeSlugId('tok')}`;
    return { token: activeStaticToken };
  },

  async loginAdmin(password: string): Promise<{ token: string }> {
    await ensureHydrated();
    if (!cachedAdminHash) {
      throw new Error('Password admin belum diatur.');
    }
    const hash = await sha256Hex(password.trim());
    if (hash !== cachedAdminHash) {
      throw new Error('Password admin salah.');
    }
    activeStaticToken = `static-${makeSlugId('tok')}`;
    return { token: activeStaticToken };
  },

  logoutAdmin(): { ok: boolean } {
    activeStaticToken = null;
    return { ok: true };
  },

  async updateStoreSettings(token: string, settings: StoreSettings): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      settings: {
        ...store.settings,
        ...settings,
        discount: sanitizeStoreDiscount(
          settings.discount !== undefined ? settings.discount : store.settings.discount
        ),
      },
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async updateContentDocs(
    token: string,
    payload: { faqs: FaqItem[]; legal: LegalDocs }
  ): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      faqs: payload.faqs.filter((f) => f.question.trim() && f.answer.trim()),
      legal: { ...store.legal, ...payload.legal },
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async createPortfolioItem(
    token: string,
    item: Omit<PortfolioItem, 'id'>
  ): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const created: PortfolioItem = { ...item, id: makeSlugId('porto') };
    const next: StorefrontPayload = { ...store, portfolio: [created, ...store.portfolio] };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async deletePortfolioItem(token: string, id: string): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      portfolio: store.portfolio.filter((item) => item.id !== id),
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async createCategory(token: string, name: string): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const clean = name.trim();
    if (!clean) throw new Error('Nama kategori wajib diisi.');
    const store = getEffectiveStore();
    if (store.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      throw new Error('Kategori tersebut sudah ada.');
    }
    const next: StorefrontPayload = { ...store, categories: [...store.categories, clean] };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async deleteCategory(token: string, name: string): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const remaining = store.categories.filter((c) => c !== name);
    if (remaining.length === 0) {
      throw new Error('Minimal harus tersisa satu kategori.');
    }
    const next: StorefrontPayload = { ...store, categories: remaining };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async createProduct(token: string, product: Omit<Product, 'id'>): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const created: Product = {
      ...product,
      id: makeSlugId('prod'),
      orderCount: 0,
      reviews: [],
    };
    const next: StorefrontPayload = { ...store, products: [created, ...store.products] };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async updateProduct(
    token: string,
    id: string,
    product: Omit<Product, 'id'>
  ): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      products: store.products.map((p) =>
        p.id === id
          ? { ...product, id, orderCount: p.orderCount ?? 0, reviews: p.reviews ?? [] }
          : p
      ),
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async deleteProduct(token: string, id: string): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      products: store.products.filter((p) => p.id !== id),
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async resetCatalog(token: string): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const next = defaultStoreData();
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async fetchMyOrders(): Promise<SavedOrder[]> {
    await ensureHydrated();
    return cachedOrders ?? [];
  },

  async fetchAdminOrders(token: string): Promise<{ orders: SavedOrder[] }> {
    await ensureHydrated();
    assertAuth(token);
    return { orders: cachedOrders ?? [] };
  },

  async confirmAllQueuedOrders(
    token: string
  ): Promise<{ confirmedCount: number; orders: SavedOrder[] }> {
    await ensureHydrated();
    assertAuth(token);
    let confirmedCount = 0;
    const next = (cachedOrders ?? []).map((o) => {
      if (o.status === 'Dalam Antrian' || o.status === 'Baru') {
        confirmedCount += 1;
        return { ...o, status: 'Di-ACC' as OrderStatus };
      }
      return o;
    });
    if (confirmedCount > 0) {
      await persistOrders(next);
    }
    return { confirmedCount, orders: next };
  },

  async updateOrderStatus(
    token: string,
    code: string,
    status: OrderStatus
  ): Promise<{ orders: SavedOrder[] }> {
    await ensureHydrated();
    assertAuth(token);
    const next = (cachedOrders ?? []).map((o) => (o.code === code ? { ...o, status } : o));
    await persistOrders(next);
    return { orders: next };
  },

  async exportStoreBackup(token: string): Promise<Blob> {
    await ensureHydrated();
    assertAuth(token);
    return new Blob([JSON.stringify(getEffectiveStore(), null, 2)], {
      type: 'application/json',
    });
  },

  async importStoreBackup(token: string, payload: unknown): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Format file backup tidak valid.');
    }
    const next = mergeWithDefaults(payload as Partial<StorefrontPayload>);
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async submitProductReview(
    productId: string,
    payload: { authorName: string; rating: number; comment: string; imageUrl?: string }
  ): Promise<{ store: StorefrontPayload; pendingModeration: boolean }> {
    await ensureHydrated();
    const store = getEffectiveStore();
    const idx = store.products.findIndex((p) => p.id === productId);
    if (idx === -1) throw new Error('Produk tidak ditemukan.');
    const approved = !store.settings.requireReviewApproval;
    const review = {
      id: makeSlugId('rev'),
      authorName: payload.authorName.trim(),
      rating: Math.max(1, Math.min(5, Math.round(payload.rating))),
      comment: payload.comment.trim(),
      imageUrl: payload.imageUrl || undefined,
      createdAt: new Date().toISOString(),
      approved,
    };
    const nextProducts = store.products.map((p, i) =>
      i === idx ? { ...p, reviews: [review, ...(p.reviews ?? [])] } : p
    );
    const next: StorefrontPayload = { ...store, products: nextProducts };
    await persistStore(next);
    return { store: toPublicStorefront(next), pendingModeration: !approved };
  },

  async fetchAdminReviews(token: string): Promise<{ reviews: AdminReviewEntry[] }> {
    await ensureHydrated();
    assertAuth(token);
    return { reviews: collectAdminReviews(getEffectiveStore()) };
  },

  async updateReviewApproval(
    token: string,
    productId: string,
    reviewId: string,
    approved: boolean
  ): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      products: store.products.map((p) =>
        p.id === productId
          ? {
              ...p,
              reviews: (p.reviews ?? []).map((r) =>
                r.id === reviewId ? { ...r, approved } : r
              ),
            }
          : p
      ),
    };
    await persistStore(next);
    return { reviews: collectAdminReviews(next), store: toPublicStorefront(next) };
  },

  async deleteProductReview(
    token: string,
    productId: string,
    reviewId: string
  ): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      products: store.products.map((p) =>
        p.id === productId
          ? {
              ...p,
              reviews: (p.reviews ?? []).filter((r) => r.id !== reviewId),
            }
          : p
      ),
    };
    await persistStore(next);
    return { reviews: collectAdminReviews(next), store: toPublicStorefront(next) };
  },

  async updateProductImage(
    token: string,
    productId: string,
    imageUrl: string
  ): Promise<StorefrontPayload> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const next: StorefrontPayload = {
      ...store,
      products: store.products.map((p) =>
        p.id === productId ? { ...p, imageUrl: imageUrl || undefined } : p
      ),
    };
    await persistStore(next);
    return toPublicStorefront(next);
  },

  async fetchAdminEvents(token: string): Promise<{ events: EventItem[] }> {
    await ensureHydrated();
    assertAuth(token);
    return { events: getEffectiveStore().events ?? [] };
  },

  async createEventItem(
    token: string,
    item: Omit<EventItem, 'id' | 'createdAt'>
  ): Promise<{ events: EventItem[]; store: StorefrontPayload }> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const created: EventItem = {
      ...item,
      id: makeSlugId('evt'),
      createdAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    };
    const nextEvents = [created, ...(store.events ?? [])];
    const next: StorefrontPayload = { ...store, events: nextEvents };
    await persistStore(next);
    return { events: nextEvents, store: toPublicStorefront(next) };
  },

  async updateEventItem(
    token: string,
    id: string,
    patch: Partial<Omit<EventItem, 'id' | 'createdAt'>>
  ): Promise<{ events: EventItem[]; store: StorefrontPayload }> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const nextEvents = (store.events ?? []).map((e) =>
      e.id === id ? { ...e, ...patch } : e
    );
    const next: StorefrontPayload = { ...store, events: nextEvents };
    await persistStore(next);
    return { events: nextEvents, store: toPublicStorefront(next) };
  },

  async deleteEventItem(
    token: string,
    id: string
  ): Promise<{ events: EventItem[]; store: StorefrontPayload }> {
    await ensureHydrated();
    assertAuth(token);
    const store = getEffectiveStore();
    const nextEvents = (store.events ?? []).filter((e) => e.id !== id);
    const next: StorefrontPayload = { ...store, events: nextEvents };
    await persistStore(next);
    return { events: nextEvents, store: toPublicStorefront(next) };
  },
};

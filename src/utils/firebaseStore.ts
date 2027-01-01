import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_FAQS,
  DEFAULT_LEGAL,
  DEFAULT_PORTFOLIO,
  DEFAULT_SETTINGS,
  INITIAL_PRODUCTS,
} from '../data/catalog';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  AdminReviewEntry,
  ArtworkVariant,
  CartItem,
  FaqItem,
  LegalDocs,
  OrderStatus,
  PaymentMethod,
  PortfolioItem,
  Product,
  ProductReview,
  PublicOrderLookup,
  SavedOrder,
  StorefrontPayload,
  StoreSettings,
} from '../types';
import { compressDataUrlForFirestore } from './imageUpload';
import { normalizeExternalImageUrl } from './imageUrl';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  generateOrderCode,
} from './whatsapp';

const ALLOWED_ARTWORKS: ArtworkVariant[] = [
  'editing',
  'layout',
  'journal',
  'slides',
  'copywriting',
  'infographic',
  'cv',
  'proposal',
  'template',
];

const STOREFRONT_DOC = doc(db, 'storefront', 'main');
const STOREFRONT_CACHE_KEY = 'aksara_storefront_cache_v1';
const STOREFRONT_CACHE_TTL_MS = 15 * 60 * 1000;

let cachedSeedStatus: boolean | null = null;
let memoryStorefrontCache: { savedAt: number; payload: StorefrontPayload } | null = null;

function readStorefrontCache(): { savedAt: number; payload: StorefrontPayload } | null {
  if (memoryStorefrontCache) return memoryStorefrontCache;
  try {
    const raw = localStorage.getItem(STOREFRONT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; payload?: StorefrontPayload };
    if (
      parsed &&
      typeof parsed.savedAt === 'number' &&
      parsed.payload &&
      Array.isArray(parsed.payload.products)
    ) {
      memoryStorefrontCache = { savedAt: parsed.savedAt, payload: parsed.payload };
      return memoryStorefrontCache;
    }
  } catch {
    // Ignore storage read errors in restricted WebViews
  }
  return null;
}

function writeStorefrontCache(payload: StorefrontPayload): void {
  const entry = { savedAt: Date.now(), payload };
  memoryStorefrontCache = entry;
  try {
    localStorage.setItem(STOREFRONT_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore quota errors in browser localStorage; memory cache remains active
  }
}

export function getCachedStorefront(): StorefrontPayload | null {
  return readStorefrontCache()?.payload ?? null;
}

export function invalidateStorefrontCache(): void {
  memoryStorefrontCache = null;
  try {
    localStorage.removeItem(STOREFRONT_CACHE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

function sanitizeArtwork(raw: string | undefined): ArtworkVariant {
  if (raw && ALLOWED_ARTWORKS.includes(raw as ArtworkVariant)) {
    return raw as ArtworkVariant;
  }
  return 'editing';
}

function makeSlugId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return new Date().toISOString();
}

function formatDisplayDate(value: unknown): string {
  const iso = formatIso(value);
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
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
  };
}

function normalizeSettings(raw?: Partial<StoreSettings>): StoreSettings {
  const base = DEFAULT_SETTINGS;
  return {
    storeName: String(raw?.storeName ?? base.storeName).slice(0, 80) || base.storeName,
    whatsappNumber: String(raw?.whatsappNumber ?? base.whatsappNumber).slice(0, 20) || base.whatsappNumber,
    greetingText: String(raw?.greetingText ?? base.greetingText).slice(0, 400),
    operatingHours: String(raw?.operatingHours ?? base.operatingHours).slice(0, 120),
    locationNote: String(raw?.locationNote ?? base.locationNote).slice(0, 120),
    heroHeadline: String(raw?.heroHeadline ?? base.heroHeadline).slice(0, 200),
    heroSubheadline: String(raw?.heroSubheadline ?? base.heroSubheadline).slice(0, 500),
    email: String(raw?.email ?? base.email).slice(0, 120),
    address: String(raw?.address ?? base.address).slice(0, 240),
    instagram: String(raw?.instagram ?? base.instagram).slice(0, 240),
    tiktok: String(raw?.tiktok ?? base.tiktok).slice(0, 240),
    requireReviewApproval:
      typeof raw?.requireReviewApproval === 'boolean'
        ? raw.requireReviewApproval
        : base.requireReviewApproval,
  };
}

function normalizeLegal(raw?: Partial<LegalDocs>): LegalDocs {
  return {
    terms: String(raw?.terms ?? DEFAULT_LEGAL.terms).slice(0, 8000),
    privacy: String(raw?.privacy ?? DEFAULT_LEGAL.privacy).slice(0, 8000),
    refund: String(raw?.refund ?? DEFAULT_LEGAL.refund).slice(0, 8000),
  };
}

function sanitizePortfolioItem(item: PortfolioItem): Record<string, unknown> {
  return {
    id: item.id,
    title: item.title.trim().slice(0, 200),
    category: item.category.trim().slice(0, 80),
    summary: item.summary.trim().slice(0, 1000),
    resultNote: item.resultNote.trim().slice(0, 300),
    artwork: sanitizeArtwork(item.artwork),
    ...(item.imageUrl ? { imageUrl: normalizeExternalImageUrl(item.imageUrl) } : {}),
  };
}

function sanitizeFaqItem(item: FaqItem): Record<string, unknown> {
  return {
    id: item.id,
    question: item.question.trim().slice(0, 400),
    answer: item.answer.trim().slice(0, 2000),
  };
}

function buildProductWriteDoc(
  product: Omit<Product, 'id'>,
  sortOrder: number,
  orderCount: number,
  imageUrl?: string
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: product.name.trim().slice(0, 140),
    category: product.category.trim().slice(0, 80) || 'Umum',
    price: Math.max(0, Math.min(1_000_000_000, Math.round(Number(product.price) || 0))),
    unit: product.unit.trim().slice(0, 60) || 'paket',
    turnaround: product.turnaround.trim().slice(0, 60) || '1–2 hari',
    revisions: product.revisions.trim().slice(0, 80) || '-',
    shortDescription: product.shortDescription.trim().slice(0, 600),
    fullDescription: product.fullDescription.trim().slice(0, 4000),
    deliverables: (product.deliverables ?? [])
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 30),
    artwork: sanitizeArtwork(product.artwork),
    inStock: Boolean(product.inStock),
    orderCount: Math.max(0, Math.floor(Number(orderCount) || 0)),
    sortOrder: Math.floor(Number(sortOrder) || 0),
    updatedAt: serverTimestamp(),
  };

  const cleanImage = (imageUrl ?? product.imageUrl ?? '').trim();
  if (cleanImage) {
    payload.imageUrl = normalizeExternalImageUrl(cleanImage);
  }
  const cleanHighlight = (product.highlight ?? '').trim().slice(0, 60);
  if (cleanHighlight) {
    payload.highlight = cleanHighlight;
  }

  return payload;
}

async function fetchStaticFallbackSeed(): Promise<StorefrontPayload> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}store.json`, {
      cache: 'no-store',
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const remote = (await res.json()) as Partial<StorefrontPayload>;
      const base = defaultStoreData();
      return {
        settings: normalizeSettings(remote.settings),
        categories:
          Array.isArray(remote.categories) && remote.categories.length > 0
            ? remote.categories
            : base.categories,
        products: Array.isArray(remote.products) ? remote.products : base.products,
        portfolio: Array.isArray(remote.portfolio) ? remote.portfolio : base.portfolio,
        faqs: Array.isArray(remote.faqs) ? remote.faqs : base.faqs,
        legal: normalizeLegal(remote.legal),
      };
    }
  } catch {
    // Use bundled catalog defaults
  }
  return defaultStoreData();
}

export async function isCurrentUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export async function signInCustomerWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInAdminWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const allowed = await isCurrentUserAdmin(result.user);
  if (!allowed) {
    const triedEmail = result.user.email || 'Google ini';
    await signOut(auth);
    throw new Error(
      `Akun ${triedEmail} belum terdaftar sebagai admin toko. Gunakan akun ${BOOTSTRAPPED_ADMIN_EMAIL}.`
    );
  }
  return result.user;
}

export async function signOutAdminGoogle(): Promise<void> {
  await signOut(auth);
}

export function subscribeCustomerAuth(
  callback: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    callback(user);
  });
}

export function subscribeAdminAuth(
  callback: (state: { ready: boolean; user: User | null; isAdmin: boolean }) => void
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback({ ready: true, user: null, isAdmin: false });
      return;
    }
    const admin = await isCurrentUserAdmin(user);
    callback({ ready: true, user, isAdmin: admin });
  });
}

export function isCatalogSeededInFirestore(): boolean | null {
  return cachedSeedStatus;
}

async function readStorefrontDoc(): Promise<{
  exists: boolean;
  settings: StoreSettings;
  categories: string[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  legal: LegalDocs;
}> {
  try {
    const snap = await getDoc(STOREFRONT_DOC);
    if (!snap.exists()) {
      const base = defaultStoreData();
      return {
        exists: false,
        settings: base.settings,
        categories: base.categories,
        portfolio: base.portfolio,
        faqs: base.faqs,
        legal: base.legal,
      };
    }
    const data = snap.data() as Record<string, unknown>;
    return {
      exists: true,
      settings: normalizeSettings(data.settings as Partial<StoreSettings> | undefined),
      categories:
        Array.isArray(data.categories) && data.categories.length > 0
          ? (data.categories as string[])
          : [...DEFAULT_CATEGORIES],
      portfolio: Array.isArray(data.portfolio)
        ? (data.portfolio as PortfolioItem[])
        : [...DEFAULT_PORTFOLIO],
      faqs: Array.isArray(data.faqs) ? (data.faqs as FaqItem[]) : [...DEFAULT_FAQS],
      legal: normalizeLegal(data.legal as Partial<LegalDocs> | undefined),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'storefront/main');
  }
}

async function ensureStorefrontDocExists(): Promise<{
  settings: StoreSettings;
  categories: string[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  legal: LegalDocs;
}> {
  const current = await readStorefrontDoc();
  if (!current.exists) {
    try {
      await setDoc(STOREFRONT_DOC, {
        settings: current.settings,
        categories: current.categories,
        portfolio: current.portfolio.map(sanitizePortfolioItem),
        faqs: current.faqs.map(sanitizeFaqItem),
        legal: current.legal,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'storefront/main');
    }
  }
  return current;
}

async function readProductsAndPublicReviews(): Promise<{
  products: Product[];
  hasProducts: boolean;
}> {
  let prodSnap;
  try {
    prodSnap = await getDocs(
      query(collection(db, 'products'), orderBy('sortOrder', 'asc'), limit(100))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'products');
  }

  let reviewSnap;
  try {
    reviewSnap = await getDocs(
      query(collection(db, 'reviews'), where('approved', '==', true), limit(200))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reviews');
  }

  const reviewsByProduct = new Map<string, { createdAtMs: number; review: ProductReview }[]>();
  for (const docSnap of reviewSnap.docs) {
    const r = docSnap.data() as Record<string, unknown>;
    const productId = String(r.productId || '');
    if (!productId) continue;
    const rawDate = r.createdAt;
    const iso = formatIso(rawDate);
    const ms = Date.parse(iso) || 0;
    const entry: ProductReview = {
      id: docSnap.id,
      authorName: String(r.authorName || 'Pelanggan'),
      rating: Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5))),
      comment: String(r.comment || ''),
      ...(typeof r.imageUrl === 'string' && r.imageUrl ? { imageUrl: r.imageUrl } : {}),
      createdAt: formatDisplayDate(rawDate),
      approved: true,
    };
    const bucket = reviewsByProduct.get(productId) ?? [];
    bucket.push({ createdAtMs: ms, review: entry });
    reviewsByProduct.set(productId, bucket);
  }

  const products: Product[] = prodSnap.docs.map((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    const revBucket = reviewsByProduct.get(docSnap.id) ?? [];
    revBucket.sort((a, b) => b.createdAtMs - a.createdAtMs);
    return {
      id: docSnap.id,
      name: String(d.name || ''),
      category: String(d.category || 'Umum'),
      price: Number(d.price) || 0,
      unit: String(d.unit || 'paket'),
      turnaround: String(d.turnaround || '-'),
      revisions: String(d.revisions || '-'),
      shortDescription: String(d.shortDescription || ''),
      fullDescription: String(d.fullDescription || ''),
      deliverables: Array.isArray(d.deliverables) ? (d.deliverables as string[]) : [],
      artwork: sanitizeArtwork(typeof d.artwork === 'string' ? d.artwork : undefined),
      ...(typeof d.imageUrl === 'string' && d.imageUrl ? { imageUrl: d.imageUrl } : {}),
      ...(typeof d.highlight === 'string' && d.highlight ? { highlight: d.highlight } : {}),
      inStock: Boolean(d.inStock),
      orderCount: Math.max(0, Math.floor(Number(d.orderCount) || 0)),
      reviews: revBucket.map((x) => x.review),
    };
  });

  return { products, hasProducts: !prodSnap.empty };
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

function mapOrderDoc(
  docId: string,
  d: Record<string, unknown>
): { ms: number; order: SavedOrder } {
  const iso = formatIso(d.createdAt);
  return {
    ms: Date.parse(iso) || 0,
    order: {
      code: String(d.code || docId),
      createdAt: formatDisplayDate(d.createdAt),
      items: Array.isArray(d.items) ? (d.items as SavedOrder['items']) : [],
      total: Number(d.total) || 0,
      customerName: String(d.customerName || ''),
      ...(typeof d.customerPhone === 'string' ? { customerPhone: d.customerPhone } : {}),
      ...(typeof d.deadline === 'string' ? { deadline: d.deadline } : {}),
      ...(typeof d.notes === 'string' ? { notes: d.notes } : {}),
      paymentMethod: (d.paymentMethod as PaymentMethod) || 'Transfer Bank',
      status: (d.status as OrderStatus) || 'Dalam Antrian',
      message: String(d.message || ''),
      waUrl: String(d.waUrl || ''),
      ...(typeof d.buyerUid === 'string' ? { buyerUid: d.buyerUid } : {}),
      ...(typeof d.buyerEmail === 'string' ? { buyerEmail: d.buyerEmail } : {}),
    },
  };
}

export function subscribeMyOrders(
  uid: string,
  onOrders: (orders: SavedOrder[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), where('buyerUid', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map((docSnap) =>
        mapOrderDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      entries.sort((a, b) => b.ms - a.ms);
      onOrders(entries.map((x) => x.order));
    },
    (error) => {
      const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
          isAnonymous: auth.currentUser?.isAnonymous,
          tenantId: auth.currentUser?.tenantId,
          providerInfo:
            auth.currentUser?.providerData.map((provider) => ({
              providerId: provider.providerId,
              displayName: provider.displayName,
              email: provider.email,
              photoUrl: provider.photoURL,
            })) || [],
        },
        operationType: OperationType.LIST,
        path: 'orders',
      };
      console.error('Firestore Error:', JSON.stringify(errInfo));
      onError(new Error(JSON.stringify(errInfo)));
    }
  );
}

export function subscribeAdminOrders(
  onOrders: (orders: SavedOrder[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const q = query(collection(db, 'orders'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map((docSnap) =>
        mapOrderDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      entries.sort((a, b) => b.ms - a.ms);
      onOrders(entries.map((x) => x.order));
    },
    (error) => {
      const errInfo = {
        error: error instanceof Error ? error.message : String(error),
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
          isAnonymous: auth.currentUser?.isAnonymous,
          tenantId: auth.currentUser?.tenantId,
          providerInfo:
            auth.currentUser?.providerData.map((provider) => ({
              providerId: provider.providerId,
              displayName: provider.displayName,
              email: provider.email,
              photoUrl: provider.photoURL,
            })) || [],
        },
        operationType: OperationType.LIST,
        path: 'orders',
      };
      console.error('Firestore Error:', JSON.stringify(errInfo));
      onError(new Error(JSON.stringify(errInfo)));
    }
  );
}

export const firebaseApi = {
  async fetchStorefront(options?: { force?: boolean }): Promise<StorefrontPayload> {
    const cached = readStorefrontCache();
    if (
      !options?.force &&
      cached &&
      Date.now() - cached.savedAt < STOREFRONT_CACHE_TTL_MS
    ) {
      return cached.payload;
    }

    try {
      const [config, prodRes] = await Promise.all([
        readStorefrontDoc(),
        readProductsAndPublicReviews(),
      ]);

      cachedSeedStatus = config.exists && prodRes.hasProducts;

      let result: StorefrontPayload;
      if (!config.exists && !prodRes.hasProducts) {
        result = await fetchStaticFallbackSeed();
      } else if (!prodRes.hasProducts) {
        const seed = await fetchStaticFallbackSeed();
        result = {
          settings: config.settings,
          categories: config.categories,
          products: seed.products,
          portfolio: config.portfolio,
          faqs: config.faqs,
          legal: config.legal,
        };
      } else {
        result = {
          settings: config.settings,
          categories: config.categories,
          products: prodRes.products,
          portfolio: config.portfolio,
          faqs: config.faqs,
          legal: config.legal,
        };
      }

      if (cachedSeedStatus) {
        writeStorefrontCache(result);
      }
      return result;
    } catch (error) {
      // Serve last cached catalog if Firestore quota is temporarily exceeded
      if (cached) {
        return cached.payload;
      }
      throw error;
    }
  },

  async seedInitialCatalogToFirebase(source?: StorefrontPayload): Promise<StorefrontPayload> {
    const base = source ?? (await fetchStaticFallbackSeed());
    const nextProducts: Product[] = [];
    try {
      const batch = writeBatch(db);
      const safeSettings = normalizeSettings(base.settings);
      const safeCategories =
        base.categories.length > 0 ? base.categories.slice(0, 50) : [...DEFAULT_CATEGORIES];
      const safePortfolio = base.portfolio.slice(0, 50).map(sanitizePortfolioItem);
      const safeFaqs = base.faqs.slice(0, 50).map(sanitizeFaqItem);
      const safeLegal = normalizeLegal(base.legal);

      batch.set(STOREFRONT_DOC, {
        settings: safeSettings,
        categories: safeCategories,
        portfolio: safePortfolio,
        faqs: safeFaqs,
        legal: safeLegal,
        updatedAt: serverTimestamp(),
      });

      const prodRefCol = collection(db, 'products');
      const existingProducts = await getDocs(query(prodRefCol, limit(100)));
      const existingCounts = new Map<string, number>();
      for (const s of existingProducts.docs) {
        const d = s.data() as Record<string, unknown>;
        existingCounts.set(s.id, Math.max(0, Math.floor(Number(d.orderCount) || 0)));
      }

      for (let i = 0; i < base.products.length; i++) {
        const p = base.products[i];
        const safeImage = p.imageUrl
          ? await compressDataUrlForFirestore(normalizeExternalImageUrl(p.imageUrl), 180_000)
          : undefined;
        const preservedCount = Math.max(
          existingCounts.get(p.id) ?? 0,
          Math.floor(Number(p.orderCount) || 0)
        );
        batch.set(
          doc(db, 'products', p.id),
          buildProductWriteDoc(p, i, preservedCount, safeImage)
        );
        nextProducts.push({
          ...p,
          ...(safeImage ? { imageUrl: safeImage } : {}),
          orderCount: preservedCount,
        });
      }

      await batch.commit();
      cachedSeedStatus = true;

      const updatedStore: StorefrontPayload = {
        settings: safeSettings,
        categories: safeCategories,
        products: nextProducts,
        portfolio: safePortfolio as unknown as PortfolioItem[],
        faqs: safeFaqs as unknown as FaqItem[],
        legal: safeLegal,
      };
      writeStorefrontCache(updatedStore);
      return updatedStore;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'storefront/main');
    }
  },

  async recordOrderClick(productId: string): Promise<StorefrontPayload> {
    const ref = doc(db, 'products', productId);
    try {
      await updateDoc(ref, {
        orderCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated: StorefrontPayload = {
        ...cached,
        products: cached.products.map((p) =>
          p.id === productId ? { ...p, orderCount: (p.orderCount ?? 0) + 1 } : p
        ),
      };
      writeStorefrontCache(updated);
      return updated;
    }
    return defaultStoreData();
  },

  async submitOrder(payload: {
    items: { productId: string; quantity: number; note: string }[];
    customerName: string;
    customerPhone: string;
    deadline: string;
    paymentMethod: PaymentMethod;
    notes: string;
  }): Promise<SavedOrder> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Silakan login dengan Google terlebih dahulu sebelum checkout pesanan.');
    }

    const customerName = payload.customerName.trim() || currentUser.displayName || 'Pelanggan';
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('Keranjang pesanan masih kosong.');
    }

    const store = await firebaseApi.fetchStorefront();
    const cartItems: CartItem[] = [];
    const savedItems: SavedOrder['items'] = [];
    const lookupItems: PublicOrderLookup['items'] = [];
    let total = 0;

    for (const reqItem of payload.items) {
      const product = store.products.find((p) => p.id === reqItem.productId);
      if (!product) {
        throw new Error('Salah satu paket di keranjang sudah tidak tersedia.');
      }
      if (!product.inStock) {
        throw new Error(`Paket "${product.name}" sedang habis.`);
      }
      const qty = Math.max(1, Math.round(Number(reqItem.quantity) || 1));
      const subtotal = product.price * qty;
      total += subtotal;
      const cleanNote = reqItem.note.trim();
      cartItems.push({ product, quantity: qty, note: cleanNote });
      savedItems.push({
        productId: product.id,
        name: product.name,
        quantity: qty,
        unitPrice: product.price,
        subtotal,
        ...(cleanNote ? { note: cleanNote } : {}),
      });
      lookupItems.push({
        name: product.name,
        quantity: qty,
        subtotal,
      });
    }

    const orderCode = generateOrderCode();
    const customerPhone = payload.customerPhone.trim();
    const deadline = payload.deadline.trim();
    const notes = payload.notes.trim();
    const message = buildWhatsAppOrderMessage({
      settings: store.settings,
      items: cartItems,
      customer: {
        name: customerName,
        phone: customerPhone,
        deadline,
        paymentMethod: payload.paymentMethod,
        notes,
      },
      orderCode,
    });
    const waUrl = buildWhatsAppUrl(store.settings.whatsappNumber, message);

    const orderRef = doc(db, 'orders', orderCode);
    const lookupRef = doc(db, 'orderLookups', orderCode);

    try {
      const batch = writeBatch(db);
      batch.set(orderRef, {
        code: orderCode,
        createdAt: serverTimestamp(),
        items: savedItems,
        total,
        customerName: customerName.slice(0, 120),
        ...(customerPhone ? { customerPhone: customerPhone.slice(0, 40) } : {}),
        ...(deadline ? { deadline: deadline.slice(0, 120) } : {}),
        ...(notes ? { notes: notes.slice(0, 1500) } : {}),
        buyerUid: currentUser.uid,
        ...(currentUser.email ? { buyerEmail: currentUser.email.slice(0, 160) } : {}),
        paymentMethod: payload.paymentMethod,
        status: 'Dalam Antrian',
        message: message.slice(0, 8000),
        waUrl: waUrl.slice(0, 12000),
      });
      batch.set(lookupRef, {
        code: orderCode,
        createdAt: serverTimestamp(),
        status: 'Dalam Antrian',
        customerDisplay: maskCustomerName(customerName),
        paymentMethod: payload.paymentMethod,
        deadline: (deadline || 'Fleksibel / Konsultasi dulu').slice(0, 120),
        total,
        items: lookupItems,
      });

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${orderCode}`);
    }

    // Best-effort orderCount increment so a missing/older product doc never blocks order creation
    if (cachedSeedStatus !== false) {
      const qtyByProduct = new Map<string, number>();
      for (const item of savedItems) {
        if (!item.productId) continue;
        qtyByProduct.set(
          item.productId,
          (qtyByProduct.get(item.productId) ?? 0) + item.quantity
        );
      }
      for (const [productId, deltaQty] of qtyByProduct.entries()) {
        void updateDoc(doc(db, 'products', productId), {
          orderCount: increment(Math.min(10000, deltaQty)),
          updatedAt: serverTimestamp(),
        }).catch(() => {
          // Non-blocking counter update
        });
      }
    }

    return {
      code: orderCode,
      createdAt: formatDisplayDate(new Date()),
      items: savedItems,
      total,
      customerName,
      ...(customerPhone ? { customerPhone } : {}),
      ...(deadline ? { deadline } : {}),
      ...(notes ? { notes } : {}),
      paymentMethod: payload.paymentMethod,
      status: 'Dalam Antrian',
      message,
      waUrl,
      buyerUid: currentUser.uid,
      ...(currentUser.email ? { buyerEmail: currentUser.email } : {}),
    };
  },

  async fetchMyOrders(): Promise<SavedOrder[]> {
    const currentUser = auth.currentUser;
    if (!currentUser) return [];
    try {
      const snap = await getDocs(
        query(
          collection(db, 'orders'),
          where('buyerUid', '==', currentUser.uid),
          limit(100)
        )
      );
      const entries = snap.docs.map((docSnap) =>
        mapOrderDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      );
      entries.sort((a, b) => b.ms - a.ms);
      return entries.map((x) => x.order);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
    }
  },

  async lookupOrderStatus(code: string): Promise<PublicOrderLookup> {
    const normalized = normalizeOrderCode(code);
    if (!/^AKS-\d{6}-\d{4}$/.test(normalized)) {
      throw new Error('Format kode pesanan tidak valid. Contoh: AKS-261230-1234.');
    }
    try {
      const snap = await getDoc(doc(db, 'orderLookups', normalized));
      if (!snap.exists()) {
        throw new Error('Kode pesanan tidak ditemukan.');
      }
      const d = snap.data() as Record<string, unknown>;
      return {
        code: String(d.code || normalized),
        createdAt: formatDisplayDate(d.createdAt),
        status: (d.status as OrderStatus) || 'Baru',
        customerDisplay: String(d.customerDisplay || 'Pelanggan'),
        paymentMethod: (d.paymentMethod as PaymentMethod) || 'Transfer Bank',
        deadline: String(d.deadline || 'Fleksibel / Konsultasi dulu'),
        total: Number(d.total) || 0,
        items: Array.isArray(d.items)
          ? (d.items as PublicOrderLookup['items'])
          : [],
      };
    } catch (error) {
      if (error instanceof Error && error.message === 'Kode pesanan tidak ditemukan.') {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `orderLookups/${normalized}`);
    }
  },

  async submitProductReview(
    productId: string,
    payload: { authorName: string; rating: number; comment: string; imageUrl?: string }
  ): Promise<{ store: StorefrontPayload; pendingModeration: boolean }> {
    const config = await readStorefrontDoc();
    const approved = !config.settings.requireReviewApproval;
    const reviewId = makeSlugId('rev');

    let finalImage: string | undefined;
    if (payload.imageUrl && payload.imageUrl.trim()) {
      finalImage = await compressDataUrlForFirestore(
        normalizeExternalImageUrl(payload.imageUrl),
        180_000
      );
    }

    try {
      await setDoc(doc(db, 'reviews', reviewId), {
        productId,
        authorName: payload.authorName.trim().slice(0, 80),
        rating: Math.max(1, Math.min(5, Math.round(payload.rating))),
        comment: payload.comment.trim().slice(0, 1000),
        ...(finalImage ? { imageUrl: finalImage } : {}),
        approved,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reviews/${reviewId}`);
    }

    const store = await firebaseApi.fetchStorefront({ force: true });
    return { store, pendingModeration: !approved };
  },

  async updateStoreSettings(settings: StoreSettings): Promise<StorefrontPayload> {
    await ensureStorefrontDocExists();
    const safeSettings = normalizeSettings(settings);
    try {
      await updateDoc(STOREFRONT_DOC, {
        settings: safeSettings,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storefront/main');
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = { ...cached, settings: safeSettings };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async updateContentDocs(payload: {
    faqs: FaqItem[];
    legal: LegalDocs;
  }): Promise<StorefrontPayload> {
    await ensureStorefrontDocExists();
    const safeFaqs = payload.faqs
      .filter((f) => f.question.trim() && f.answer.trim())
      .slice(0, 50)
      .map(sanitizeFaqItem);
    const safeLegal = normalizeLegal(payload.legal);
    try {
      await updateDoc(STOREFRONT_DOC, {
        faqs: safeFaqs,
        legal: safeLegal,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storefront/main');
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = {
        ...cached,
        faqs: safeFaqs as unknown as FaqItem[],
        legal: safeLegal,
      };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async createPortfolioItem(item: Omit<PortfolioItem, 'id'>): Promise<StorefrontPayload> {
    const current = await ensureStorefrontDocExists();
    const safeImage = item.imageUrl
      ? await compressDataUrlForFirestore(normalizeExternalImageUrl(item.imageUrl), 140_000)
      : undefined;
    const created: PortfolioItem = {
      ...item,
      id: makeSlugId('porto'),
      ...(safeImage ? { imageUrl: safeImage } : {}),
    };
    const nextList = [created, ...current.portfolio].slice(0, 50).map(sanitizePortfolioItem);
    try {
      await updateDoc(STOREFRONT_DOC, {
        portfolio: nextList,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storefront/main');
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = { ...cached, portfolio: nextList as unknown as PortfolioItem[] };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async deletePortfolioItem(id: string): Promise<StorefrontPayload> {
    const current = await ensureStorefrontDocExists();
    const nextList = current.portfolio.filter((item) => item.id !== id).map(sanitizePortfolioItem);
    try {
      await updateDoc(STOREFRONT_DOC, {
        portfolio: nextList,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storefront/main');
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = { ...cached, portfolio: nextList as unknown as PortfolioItem[] };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async createCategory(name: string): Promise<StorefrontPayload> {
    const clean = name.trim();
    if (!clean) throw new Error('Nama kategori wajib diisi.');
    const current = await ensureStorefrontDocExists();
    if (current.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      throw new Error('Kategori tersebut sudah ada.');
    }
    const nextCats = [...current.categories, clean].slice(0, 50);
    try {
      await updateDoc(STOREFRONT_DOC, {
        categories: nextCats,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storefront/main');
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = { ...cached, categories: nextCats };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async deleteCategory(name: string): Promise<StorefrontPayload> {
    const current = await ensureStorefrontDocExists();
    const remaining = current.categories.filter((c) => c !== name);
    if (remaining.length === 0) {
      throw new Error('Minimal harus tersisa satu kategori.');
    }
    try {
      await updateDoc(STOREFRONT_DOC, {
        categories: remaining,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'storefront/main');
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = { ...cached, categories: remaining };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async createProduct(product: Omit<Product, 'id'>): Promise<StorefrontPayload> {
    const safeImage = product.imageUrl
      ? await compressDataUrlForFirestore(normalizeExternalImageUrl(product.imageUrl), 180_000)
      : undefined;
    const id = makeSlugId('prod');
    try {
      const existingSnap = await getDocs(query(collection(db, 'products'), limit(100)));
      const minSort = existingSnap.docs.reduce((min, d) => {
        const val = Number((d.data() as Record<string, unknown>).sortOrder);
        return Number.isFinite(val) ? Math.min(min, val) : min;
      }, 0);
      await setDoc(
        doc(db, 'products', id),
        buildProductWriteDoc(product, minSort - 1, 0, safeImage)
      );
      cachedSeedStatus = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const created: Product = {
        ...product,
        id,
        ...(safeImage ? { imageUrl: safeImage } : {}),
        orderCount: 0,
        reviews: [],
      };
      const updated = { ...cached, products: [created, ...cached.products] };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async updateProduct(id: string, product: Omit<Product, 'id'>): Promise<StorefrontPayload> {
    const ref = doc(db, 'products', id);
    const safeImage = product.imageUrl
      ? await compressDataUrlForFirestore(normalizeExternalImageUrl(product.imageUrl), 180_000)
      : undefined;
    try {
      const snap = await getDoc(ref);
      const prev = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
      const orderCount = Math.max(0, Math.floor(Number(prev.orderCount) || 0));
      const sortOrder = Number.isFinite(Number(prev.sortOrder)) ? Number(prev.sortOrder) : 0;
      await setDoc(ref, buildProductWriteDoc(product, sortOrder, orderCount, safeImage));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${id}`);
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = {
        ...cached,
        products: cached.products.map((p) =>
          p.id === id
            ? {
                ...p,
                ...product,
                id,
                ...(safeImage ? { imageUrl: safeImage } : { imageUrl: undefined }),
              }
            : p
        ),
      };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async updateProductImage(productId: string, imageUrl: string): Promise<StorefrontPayload> {
    const ref = doc(db, 'products', productId);
    const clean = imageUrl.trim()
      ? await compressDataUrlForFirestore(normalizeExternalImageUrl(imageUrl), 180_000)
      : '';
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Produk tidak ditemukan di Firebase.');
      const prev = snap.data() as Record<string, unknown>;
      await setDoc(
        ref,
        buildProductWriteDoc(
          {
            name: String(prev.name || ''),
            category: String(prev.category || 'Umum'),
            price: Number(prev.price) || 0,
            unit: String(prev.unit || 'paket'),
            turnaround: String(prev.turnaround || '-'),
            revisions: String(prev.revisions || '-'),
            shortDescription: String(prev.shortDescription || ''),
            fullDescription: String(prev.fullDescription || ''),
            deliverables: Array.isArray(prev.deliverables) ? (prev.deliverables as string[]) : [],
            artwork: sanitizeArtwork(typeof prev.artwork === 'string' ? prev.artwork : undefined),
            highlight: typeof prev.highlight === 'string' ? prev.highlight : undefined,
            inStock: Boolean(prev.inStock),
          },
          Number.isFinite(Number(prev.sortOrder)) ? Number(prev.sortOrder) : 0,
          Math.max(0, Math.floor(Number(prev.orderCount) || 0)),
          clean || undefined
        )
      );
    } catch (error) {
      if (error instanceof Error && error.message === 'Produk tidak ditemukan di Firebase.') {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = {
        ...cached,
        products: cached.products.map((p) =>
          p.id === productId
            ? { ...p, ...(clean ? { imageUrl: clean } : { imageUrl: undefined }) }
            : p
        ),
      };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async deleteProduct(id: string): Promise<StorefrontPayload> {
    try {
      await deleteDoc(doc(db, 'products', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
    }
    const cached = readStorefrontCache()?.payload;
    if (cached) {
      const updated = { ...cached, products: cached.products.filter((p) => p.id !== id) };
      writeStorefrontCache(updated);
      return updated;
    }
    return firebaseApi.fetchStorefront({ force: true });
  },

  async resetCatalog(): Promise<StorefrontPayload> {
    const base = defaultStoreData();
    return firebaseApi.seedInitialCatalogToFirebase(base);
  },

  async fetchAdminOrders(): Promise<{ orders: SavedOrder[] }> {
    try {
      const snap = await getDocs(
        query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100))
      );
      const orders: SavedOrder[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          code: String(d.code || docSnap.id),
          createdAt: formatDisplayDate(d.createdAt),
          items: Array.isArray(d.items) ? (d.items as SavedOrder['items']) : [],
          total: Number(d.total) || 0,
          customerName: String(d.customerName || ''),
          ...(typeof d.customerPhone === 'string' ? { customerPhone: d.customerPhone } : {}),
          ...(typeof d.deadline === 'string' ? { deadline: d.deadline } : {}),
          ...(typeof d.notes === 'string' ? { notes: d.notes } : {}),
          paymentMethod: (d.paymentMethod as PaymentMethod) || 'Transfer Bank',
          status: (d.status as OrderStatus) || 'Dalam Antrian',
          message: String(d.message || ''),
          waUrl: String(d.waUrl || ''),
          ...(typeof d.buyerUid === 'string' ? { buyerUid: d.buyerUid } : {}),
          ...(typeof d.buyerEmail === 'string' ? { buyerEmail: d.buyerEmail } : {}),
        };
      });
      return { orders };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
    }
  },

  async updateOrderStatus(
    code: string,
    status: OrderStatus
  ): Promise<{ orders: SavedOrder[] }> {
    const cleanCode = normalizeOrderCode(code);
    const orderRef = doc(db, 'orders', cleanCode);
    const lookupRef = doc(db, 'orderLookups', cleanCode);
    try {
      const [orderSnap, lookupSnap] = await Promise.all([
        getDoc(orderRef),
        getDoc(lookupRef),
      ]);
      if (!orderSnap.exists()) {
        throw new Error(`Pesanan ${cleanCode} tidak ditemukan di server.`);
      }
      const orderData = orderSnap.data() as Record<string, unknown>;
      const batch = writeBatch(db);
      batch.update(orderRef, { status });

      if (lookupSnap.exists()) {
        batch.update(lookupRef, { status });
      } else {
        const rawItems = Array.isArray(orderData.items)
          ? (orderData.items as { name?: string; quantity?: number; subtotal?: number }[])
          : [];
        batch.set(lookupRef, {
          code: cleanCode,
          createdAt: serverTimestamp(),
          status,
          customerDisplay: maskCustomerName(String(orderData.customerName || 'Pelanggan')),
          paymentMethod: (orderData.paymentMethod as PaymentMethod) || 'Transfer Bank',
          deadline: String(orderData.deadline || 'Fleksibel / Konsultasi dulu').slice(0, 120),
          total: Math.max(0, Number(orderData.total) || 0),
          items: rawItems.map((it) => ({
            name: String(it.name || 'Layanan'),
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
            subtotal: Math.max(0, Number(it.subtotal) || 0),
          })),
        });
      }

      await batch.commit();
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('tidak ditemukan di server.')
      ) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `orders/${cleanCode}`);
    }
    return firebaseApi.fetchAdminOrders();
  },

  async confirmAllQueuedOrders(): Promise<{ confirmedCount: number; orders: SavedOrder[] }> {
    let confirmedCount = 0;
    try {
      const [ordersSnap, lookupsSnap] = await Promise.all([
        getDocs(query(collection(db, 'orders'), limit(200))),
        getDocs(query(collection(db, 'orderLookups'), limit(200))),
      ]);
      const existingLookups = new Set(lookupsSnap.docs.map((d) => d.id));
      const queuedDocs = ordersSnap.docs.filter((docSnap) => {
        const status = String((docSnap.data() as Record<string, unknown>).status || 'Dalam Antrian');
        return status === 'Dalam Antrian' || status === 'Baru';
      });

      // Process in chunks of 200 orders (<= 400 writes per batch, under Firestore's 500-op cap)
      const CHUNK_SIZE = 200;
      for (let i = 0; i < queuedDocs.length; i += CHUNK_SIZE) {
        const chunk = queuedDocs.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const docSnap of chunk) {
          const orderData = docSnap.data() as Record<string, unknown>;
          const cleanCode = normalizeOrderCode(String(orderData.code || docSnap.id));
          const orderRef = doc(db, 'orders', docSnap.id);
          const lookupRef = doc(db, 'orderLookups', cleanCode);
          batch.update(orderRef, { status: 'Di-ACC' });

          if (existingLookups.has(cleanCode)) {
            batch.update(lookupRef, { status: 'Di-ACC' });
          } else {
            const rawItems = Array.isArray(orderData.items)
              ? (orderData.items as { name?: string; quantity?: number; subtotal?: number }[])
              : [];
            batch.set(lookupRef, {
              code: cleanCode,
              createdAt: serverTimestamp(),
              status: 'Di-ACC',
              customerDisplay: maskCustomerName(String(orderData.customerName || 'Pelanggan')),
              paymentMethod: (orderData.paymentMethod as PaymentMethod) || 'Transfer Bank',
              deadline: String(orderData.deadline || 'Fleksibel / Konsultasi dulu').slice(0, 120),
              total: Math.max(0, Number(orderData.total) || 0),
              items: rawItems.map((it) => ({
                name: String(it.name || 'Layanan'),
                quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
                subtotal: Math.max(0, Number(it.subtotal) || 0),
              })),
            });
          }
          confirmedCount += 1;
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'orders');
    }

    const res = await firebaseApi.fetchAdminOrders();
    return { confirmedCount, orders: res.orders };
  },

  async fetchAdminReviews(): Promise<{ reviews: AdminReviewEntry[] }> {
    const cachedProducts = readStorefrontCache()?.payload.products;
    let revSnap;
    const nameMap = new Map<string, string>();
    try {
      if (cachedProducts && cachedProducts.length > 0) {
        for (const p of cachedProducts) {
          nameMap.set(p.id, p.name);
        }
        revSnap = await getDocs(query(collection(db, 'reviews'), limit(200)));
      } else {
        const [prodSnap, rSnap] = await Promise.all([
          getDocs(query(collection(db, 'products'), limit(100))),
          getDocs(query(collection(db, 'reviews'), limit(200))),
        ]);
        revSnap = rSnap;
        for (const p of prodSnap.docs) {
          nameMap.set(p.id, String((p.data() as Record<string, unknown>).name || p.id));
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'reviews');
    }

    const entries: { ms: number; item: AdminReviewEntry }[] = revSnap.docs.map((docSnap) => {
      const r = docSnap.data() as Record<string, unknown>;
      const productId = String(r.productId || '');
      const iso = formatIso(r.createdAt);
      return {
        ms: Date.parse(iso) || 0,
        item: {
          id: docSnap.id,
          productId,
          productName: nameMap.get(productId) || productId,
          authorName: String(r.authorName || 'Pelanggan'),
          rating: Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5))),
          comment: String(r.comment || ''),
          ...(typeof r.imageUrl === 'string' && r.imageUrl ? { imageUrl: r.imageUrl } : {}),
          createdAt: formatDisplayDate(r.createdAt),
          approved: r.approved !== false,
        },
      };
    });

    entries.sort((a, b) => b.ms - a.ms);
    return { reviews: entries.map((x) => x.item) };
  },

  async updateReviewApproval(
    _productId: string,
    reviewId: string,
    approved: boolean
  ): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
    try {
      await updateDoc(doc(db, 'reviews', reviewId), { approved });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `reviews/${reviewId}`);
    }
    const [reviewsRes, store] = await Promise.all([
      firebaseApi.fetchAdminReviews(),
      firebaseApi.fetchStorefront({ force: true }),
    ]);
    return { reviews: reviewsRes.reviews, store };
  },

  async deleteProductReview(
    _productId: string,
    reviewId: string
  ): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `reviews/${reviewId}`);
    }
    const [reviewsRes, store] = await Promise.all([
      firebaseApi.fetchAdminReviews(),
      firebaseApi.fetchStorefront({ force: true }),
    ]);
    return { reviews: reviewsRes.reviews, store };
  },

  async exportStoreBackup(): Promise<Blob> {
    const store = await firebaseApi.fetchStorefront();
    return new Blob([JSON.stringify(store, null, 2)], {
      type: 'application/json',
    });
  },

  async importStoreBackup(payload: unknown): Promise<StorefrontPayload> {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Format file backup tidak valid.');
    }
    const raw = payload as Partial<StorefrontPayload>;
    const base = defaultStoreData();
    const merged: StorefrontPayload = {
      settings: normalizeSettings(raw.settings),
      categories:
        Array.isArray(raw.categories) && raw.categories.length > 0
          ? raw.categories
          : base.categories,
      products: Array.isArray(raw.products) ? raw.products : base.products,
      portfolio: Array.isArray(raw.portfolio) ? raw.portfolio : base.portfolio,
      faqs: Array.isArray(raw.faqs) ? raw.faqs : base.faqs,
      legal: normalizeLegal(raw.legal),
    };
    return firebaseApi.seedInitialCatalogToFirebase(merged);
  },
};

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_EVENTS,
  DEFAULT_FAQS,
  DEFAULT_LEGAL,
  DEFAULT_PORTFOLIO,
  DEFAULT_SETTINGS,
  INITIAL_PRODUCTS,
} from './src/data/catalog.ts';
import {
  computeOrderTotals,
  sanitizeProductDiscountPercent,
  sanitizeStoreDiscount,
} from './src/utils/discount.ts';
import type {
  AdminReviewEntry,
  ArtworkVariant,
  EventItem,
  FaqItem,
  LegalDocs,
  OrderStatus,
  PaymentMethod,
  PortfolioItem,
  Product,
  ProductReview,
  PublicOrderLookup,
  SavedOrder,
  StoreSettings,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const PUBLIC_STORE_FILE = path.resolve(DATA_DIR, 'store.json');
const PRIVATE_DATA_FILE = path.resolve(DATA_DIR, 'private.json');

const EVENT_IMAGE_EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const EVENT_VIDEO_EXT_BY_MIME: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'video/ogg': 'ogg',
};

const EVENT_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
  ogg: 'video/ogg',
  ogv: 'video/ogg',
};

const EVENT_VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogg', 'ogv']);
const EVENT_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif|mp4|webm|mov|m4v|ogg|ogv)$/;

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
const ALLOWED_PAYMENTS: PaymentMethod[] = ['Transfer Bank', 'QRIS', 'E-Wallet'];
const ALLOWED_ORDER_STATUSES: OrderStatus[] = [
  'Dalam Antrian',
  'Di-ACC',
  'Diproses',
  'Selesai',
  'Dibatalkan',
  'Baru',
];
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface PublicStoreData {
  settings: StoreSettings;
  categories: string[];
  products: Product[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  legal: LegalDocs;
  events: EventItem[];
}

interface AdminCredential {
  salt: string;
  hash: string;
  createdAt: string;
}

interface StoredOrder extends SavedOrder {
  deviceHash?: string;
}

interface PrivateStoreData {
  adminCredential: AdminCredential | null;
  orders: StoredOrder[];
}

const activeTokens = new Map<string, number>();
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function ensureUploadsDir(): void {
  ensureDataDir();
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function resolveEventUploadExtension(
  contentTypeHeader: string | undefined,
  encodedFileNameHeader: string | undefined
): { ext: string; mediaType: 'image' | 'video' } | null {
  const mime = (contentTypeHeader ?? '').split(';')[0].trim().toLowerCase();
  if (EVENT_IMAGE_EXT_BY_MIME[mime]) {
    return { ext: EVENT_IMAGE_EXT_BY_MIME[mime], mediaType: 'image' };
  }
  if (EVENT_VIDEO_EXT_BY_MIME[mime]) {
    return { ext: EVENT_VIDEO_EXT_BY_MIME[mime], mediaType: 'video' };
  }
  if (encodedFileNameHeader) {
    let decoded = encodedFileNameHeader;
    try {
      decoded = decodeURIComponent(encodedFileNameHeader);
    } catch {
      decoded = encodedFileNameHeader;
    }
    const ext = path.extname(decoded).replace(/^\./, '').toLowerCase();
    if (ext && EVENT_MIME_BY_EXT[ext]) {
      return {
        ext,
        mediaType: EVENT_VIDEO_EXTS.has(ext) ? 'video' : 'image',
      };
    }
  }
  return null;
}

function resolveSafeUploadPath(filename: string): string | null {
  if (!EVENT_FILENAME_RE.test(filename)) return null;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return resolved;
}

function deleteLocalEventMediaIfOwned(mediaUrl: string | undefined): void {
  if (!mediaUrl || !mediaUrl.startsWith('/api/media/events/')) return;
  const filename = mediaUrl.slice('/api/media/events/'.length);
  const resolved = resolveSafeUploadPath(filename);
  if (!resolved) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Best-effort cleanup
  }
}

function atomicWriteJson(filePath: string, data: unknown): void {
  ensureDataDir();
  const tempPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

function readPublicStore(): PublicStoreData {
  try {
    if (fs.existsSync(PUBLIC_STORE_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(PUBLIC_STORE_FILE, 'utf8')
      ) as Partial<PublicStoreData>;
      return {
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
          discount: sanitizeStoreDiscount(
            parsed.settings?.discount !== undefined
              ? parsed.settings.discount
              : DEFAULT_SETTINGS.discount
          ),
        },
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
            : [...DEFAULT_CATEGORIES],
        products: Array.isArray(parsed.products)
          ? parsed.products
          : [...INITIAL_PRODUCTS],
        portfolio: Array.isArray(parsed.portfolio)
          ? parsed.portfolio
          : [...DEFAULT_PORTFOLIO],
        faqs: Array.isArray(parsed.faqs)
          ? parsed.faqs
          : [...DEFAULT_FAQS],
        legal: { ...DEFAULT_LEGAL, ...(parsed.legal ?? {}) },
        events: Array.isArray(parsed.events)
          ? parsed.events
          : DEFAULT_EVENTS.map((e) => ({ ...e })),
      };
    }
  } catch {
    // Fall back to defaults below
  }
  const initial: PublicStoreData = {
    settings: { ...DEFAULT_SETTINGS },
    categories: [...DEFAULT_CATEGORIES],
    products: INITIAL_PRODUCTS.map((p) => ({
      ...p,
      deliverables: [...p.deliverables],
      reviews: [],
    })),
    portfolio: DEFAULT_PORTFOLIO.map((p) => ({ ...p })),
    faqs: DEFAULT_FAQS.map((f) => ({ ...f })),
    legal: { ...DEFAULT_LEGAL },
    events: DEFAULT_EVENTS.map((e) => ({ ...e })),
  };
  atomicWriteJson(PUBLIC_STORE_FILE, initial);
  return initial;
}

function writePublicStore(data: PublicStoreData): void {
  atomicWriteJson(PUBLIC_STORE_FILE, data);
}

function toPublicStorefront(store: PublicStoreData): PublicStoreData {
  return {
    ...store,
    products: store.products.map((p) => ({
      ...p,
      reviews: (p.reviews ?? []).filter((r) => r.approved !== false),
    })),
    events: (store.events ?? []).filter((e) => e.active !== false),
  };
}

function collectAllReviews(store: PublicStoreData): AdminReviewEntry[] {
  const list: AdminReviewEntry[] = [];
  for (const product of store.products) {
    for (const review of product.reviews ?? []) {
      list.push({
        ...review,
        approved: review.approved !== false,
        productId: product.id,
        productName: product.name,
      });
    }
  }
  return list;
}

function readPrivateStore(): PrivateStoreData {
  try {
    if (fs.existsSync(PRIVATE_DATA_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(PRIVATE_DATA_FILE, 'utf8')
      ) as Partial<PrivateStoreData>;
      return {
        adminCredential: parsed.adminCredential ?? null,
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      };
    }
  } catch {
    // Ignore malformed file and recreate clean structure
  }
  return {
    adminCredential: null,
    orders: [],
  };
}

function writePrivateStore(data: PrivateStoreData): void {
  atomicWriteJson(PRIVATE_DATA_FILE, data);
}

function extractDeviceId(req: Request): string | null {
  const raw = req.headers['x-device-id'];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(trimmed)) return null;
  return trimmed;
}

function hashDeviceId(deviceId: string): string {
  return crypto.createHash('sha256').update(`aksara-device:${deviceId}`).digest('hex');
}

function sanitizePublicOrder(order: StoredOrder): SavedOrder {
  const { deviceHash: _deviceHash, ...publicFields } = order;
  return publicFields;
}

function sanitizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '6281234567890';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function formatRupiahServer(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function generateOrderCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomInt(1000, 9999);
  return `AKS-${yy}${mm}${dd}-${rand}`;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeSocialUrl(value: unknown): string {
  const raw = sanitizeText(value, 200);
  if (!raw) return '';
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? raw : '';
    } catch {
      return '';
    }
  }
  return '';
}

function isValidImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(url)) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidEventMediaUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/api/media/events/')) {
    const filename = url.slice('/api/media/events/'.length);
    return Boolean(resolveSafeUploadPath(filename));
  }
  if (url.startsWith('/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidCtaUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('#')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function maskCustomerName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (part.length <= 2) return `${part[0] ?? '*'}*`;
      return `${part[0]}${'*'.repeat(Math.min(4, part.length - 1))}`;
    })
    .join(' ');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeProductInput(
  raw: Record<string, unknown>,
  fallbackId?: string
): { product?: Product; error?: string } {
  const name = sanitizeText(raw.name, 120);
  const category = sanitizeText(raw.category, 60);
  const price = Number(raw.price);
  const unit = sanitizeText(raw.unit, 40) || 'paket';
  const turnaround = sanitizeText(raw.turnaround, 40) || '1–2 hari';
  const revisions = sanitizeText(raw.revisions, 40) || 'Gratis 1x revisi';
  const shortDescription = sanitizeText(raw.shortDescription, 280);
  const fullDescription =
    sanitizeText(raw.fullDescription, 1500) ||
    shortDescription ||
    'Layanan berkualitas dengan pemesanan langsung melalui WhatsApp.';
  const highlight = sanitizeText(raw.highlight, 40);
  const inStock = typeof raw.inStock === 'boolean' ? raw.inStock : true;
  const rawImage = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : '';

  if (!name) return { error: 'Nama produk/layanan wajib diisi.' };
  if (!category) return { error: 'Kategori wajib dipilih.' };
  if (!Number.isFinite(price) || price < 0 || price > 1_000_000_000) {
    return { error: 'Harga harus berupa angka positif yang valid.' };
  }
  if (!isValidImageUrl(rawImage)) {
    return {
      error:
        'Format gambar tidak valid. Gunakan URL http/https atau unggah gambar PNG/JPG/WebP/GIF.',
    };
  }

  const rawArtwork = sanitizeText(raw.artwork, 30) as ArtworkVariant;
  const artwork: ArtworkVariant = ALLOWED_ARTWORKS.includes(rawArtwork)
    ? rawArtwork
    : 'editing';

  const deliverablesRaw = Array.isArray(raw.deliverables)
    ? raw.deliverables
    : typeof raw.deliverables === 'string'
      ? raw.deliverables.split('\n')
      : [];
  const deliverables = deliverablesRaw
    .map((entry) => sanitizeText(entry, 160))
    .filter(Boolean)
    .slice(0, 12);

  const id =
    fallbackId ||
    `item-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;

  const discountPercent = sanitizeProductDiscountPercent(raw.discountPercent);

  return {
    product: {
      id,
      name,
      category,
      price: Math.round(price),
      unit,
      turnaround,
      revisions,
      shortDescription:
        shortDescription || 'Pemesanan praktis dengan pesan otomatis ke WhatsApp.',
      fullDescription,
      deliverables:
        deliverables.length > 0
          ? deliverables
          : ['Hasil rapi siap digunakan', 'Konfirmasi dan dukungan via WhatsApp'],
      artwork,
      ...(rawImage ? { imageUrl: rawImage } : {}),
      ...(highlight ? { highlight } : {}),
      inStock,
      ...(discountPercent !== undefined ? { discountPercent } : {}),
      orderCount: Math.max(0, Math.floor(Number(raw.orderCount) || 0)),
      reviews: [],
    },
  };
}

function hashPassword(password: string, saltHex?: string): AdminCredential {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
}

function verifySecretEqual(input: string, secret: string): boolean {
  const digestA = crypto.createHash('sha256').update(input).digest();
  const digestB = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyAdminPassword(candidate: string): boolean {
  const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
  if (envPasscode) {
    return verifySecretEqual(candidate, envPasscode);
  }
  const priv = readPrivateStore();
  if (!priv.adminCredential) return false;
  const derived = crypto.scryptSync(candidate, priv.adminCredential.salt, 64);
  const expected = Buffer.from(priv.adminCredential.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function issueToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeTokens.set(token, Date.now() + TOKEN_TTL_MS);
  return token;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const expiry = activeTokens.get(token);
  if (!expiry) return false;
  if (Date.now() > expiry) {
    activeTokens.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir.' });
    return;
  }
  next();
}

async function startServer(): Promise<void> {
  readPublicStore();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Exact-origin CORS allowlist (for hosting the frontend on GitHub Pages connected to this Node backend)
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter((o) => /^https?:\/\//i.test(o))
  );
  if (allowedOrigins.size > 0) {
    app.use('/api', (req, res, next) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Device-Id, X-File-Name, Range'
        );
        res.setHeader(
          'Access-Control-Expose-Headers',
          'Content-Range, Accept-Ranges, Content-Length'
        );
        res.setHeader('Access-Control-Max-Age', '86400');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      }
      next();
    });
  }

  // Streaming binary event media upload (NO MB limit; registered BEFORE express.json)
  app.post('/api/admin/events/upload', requireAdmin, (req, res) => {
    const rawFileName =
      typeof req.headers['x-file-name'] === 'string'
        ? req.headers['x-file-name']
        : undefined;
    const resolvedType = resolveEventUploadExtension(
      typeof req.headers['content-type'] === 'string'
        ? req.headers['content-type']
        : undefined,
      rawFileName
    );
    if (!resolvedType) {
      res.status(400).json({
        error:
          'Format file tidak didukung. Gunakan gambar (JPG, PNG, WebP, GIF) atau video (MP4, WebM, MOV, M4V, OGG).',
      });
      return;
    }

    ensureUploadsDir();
    const filename = `event-${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${resolvedType.ext}`;
    const targetPath = resolveSafeUploadPath(filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }

    req.setTimeout(0);
    res.setTimeout(0);

    let fileSize = 0;
    let finished = false;
    const writeStream = fs.createWriteStream(targetPath);

    const cleanupPartial = () => {
      try {
        if (fs.existsSync(targetPath)) {
          fs.unlinkSync(targetPath);
        }
      } catch {
        // Ignore cleanup failure
      }
    };

    req.on('data', (chunk: Buffer) => {
      fileSize += chunk.length;
    });

    req.on('aborted', () => {
      if (finished) return;
      finished = true;
      writeStream.destroy();
      cleanupPartial();
    });

    req.on('error', () => {
      if (finished) return;
      finished = true;
      writeStream.destroy();
      cleanupPartial();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Koneksi unggahan terputus.' });
      }
    });

    writeStream.on('error', () => {
      if (finished) return;
      finished = true;
      cleanupPartial();
      if (!res.headersSent) {
        res.status(500).json({ error: 'Gagal menyimpan file media ke server.' });
      }
    });

    writeStream.on('finish', () => {
      if (finished) return;
      finished = true;
      if (fileSize === 0) {
        cleanupPartial();
        res.status(400).json({ error: 'File yang diunggah kosong.' });
        return;
      }
      res.status(201).json({
        mediaUrl: `/api/media/events/${filename}`,
        mediaType: resolvedType.mediaType,
        fileSize,
      });
    });

    req.pipe(writeStream);
  });

  // Public Range-capable media streaming for uploaded event images & videos
  app.get('/api/media/events/:filename', (req, res) => {
    const filename = sanitizeText(req.params.filename, 140);
    const resolved = resolveSafeUploadPath(filename);
    if (!resolved) {
      res.status(400).json({ error: 'Nama file media tidak valid.' });
      return;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        res.status(404).json({ error: 'File media tidak ditemukan.' });
        return;
      }
    } catch {
      res.status(404).json({ error: 'File media tidak ditemukan.' });
      return;
    }

    const ext = path.extname(filename).replace(/^\./, '').toLowerCase();
    const contentType = EVENT_MIME_BY_EXT[ext] || 'application/octet-stream';
    const totalSize = stat.size;

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      const startStr = match[1];
      const endStr = match[2];
      let start = 0;
      let end = totalSize - 1;

      if (startStr === '' && endStr !== '') {
        const suffix = Number(endStr);
        if (!Number.isFinite(suffix) || suffix <= 0) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }
        start = Math.max(0, totalSize - suffix);
      } else {
        start = startStr ? Number(startStr) : 0;
        end = endStr ? Math.min(totalSize - 1, Number(endStr)) : totalSize - 1;
      }

      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        start >= totalSize ||
        end < start
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', chunkSize);

      const stream = fs.createReadStream(resolved, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    res.setHeader('Content-Length', totalSize);
    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });

  app.use(express.json({ limit: '50mb' }));

  // Dynamic SEO endpoints (defaulting to the official domain https://aksara.id)
  const getOfficialSiteUrl = (): string => {
    const raw = (process.env.SITE_URL ?? '').trim().replace(/\/$/, '');
    if (raw && /^https?:\/\//i.test(raw)) {
      return raw;
    }
    return 'https://aksara.id';
  };

  app.get('/robots.txt', (_req, res) => {
    const baseUrl = getOfficialSiteUrl();
    res.type('text/plain').send(
      ['User-agent: *', 'Allow: /', 'Disallow: /api/', `Sitemap: ${baseUrl}/sitemap.xml`, ''].join(
        '\n'
      )
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = getOfficialSiteUrl();
    const store = readPublicStore();
    const today = new Date().toISOString().split('T')[0];

    const urls = [
      { loc: `${baseUrl}/`, priority: '1.0' },
      ...store.products.map((p) => ({
        loc: `${baseUrl}/?produk=${encodeURIComponent(p.id)}`,
        priority: '0.8',
      })),
    ];

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map(
        (u) =>
          `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${today}</lastmod><priority>${u.priority}</priority></url>`
      ),
      '</urlset>',
    ].join('\n');

    res.type('application/xml').send(xml);
  });

  // Public storefront endpoint (only returns approved reviews; never cached so admin edits appear immediately)
  app.get('/api/storefront', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const store = readPublicStore();
    res.json(toPublicStorefront(store));
  });

  // Public order status tracking (returns masked customer name, never phone/private notes)
  app.get('/api/orders/:code', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`track:${ip}`, 30, 5 * 60 * 1000)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan pelacakan. Silakan coba beberapa saat lagi.',
      });
      return;
    }

    const code = sanitizeText(req.params.code, 40).toUpperCase();
    if (!/^AKS-\d{6}-\d{4}$/.test(code)) {
      res.status(400).json({
        error: 'Format kode pesanan tidak valid. Contoh: AKS-261230-1234.',
      });
      return;
    }

    const priv = readPrivateStore();
    const found = priv.orders.find((o) => o.code.toUpperCase() === code);
    if (!found) {
      res.status(404).json({
        error: 'Kode pesanan tidak ditemukan. Periksa kembali kode dari ringkasan WhatsApp Anda.',
      });
      return;
    }

    const publicResult: PublicOrderLookup = {
      code: found.code,
      createdAt: found.createdAt,
      status: found.status,
      customerDisplay: maskCustomerName(found.customerName),
      paymentMethod: found.paymentMethod,
      deadline: found.deadline || 'Fleksibel',
      ...(found.subtotal !== undefined ? { subtotal: found.subtotal } : {}),
      ...(found.discountLabel ? { discountLabel: found.discountLabel } : {}),
      ...(found.discountAmount !== undefined ? { discountAmount: found.discountAmount } : {}),
      total: found.total,
      items: found.items.map((it) => ({
        name: it.name,
        quantity: it.quantity,
        subtotal: it.subtotal,
      })),
    };
    res.json(publicResult);
  });

  // Device-scoped customer order history (no login required, never exposes other users' orders)
  app.get('/api/my-orders', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`myorders:${ip}`, 60, 5 * 60 * 1000)) {
      res.status(429).json({
        error: 'Terlalu banyak permintaan. Silakan tunggu sebentar.',
      });
      return;
    }

    const deviceId = extractDeviceId(req);
    if (!deviceId) {
      res.json({ orders: [] });
      return;
    }

    const targetHash = hashDeviceId(deviceId);
    const targetBuf = Buffer.from(targetHash, 'hex');
    const priv = readPrivateStore();
    const mine = priv.orders
      .filter((order) => {
        if (!order.deviceHash || order.deviceHash.length !== targetHash.length) {
          return false;
        }
        try {
          return crypto.timingSafeEqual(Buffer.from(order.deviceHash, 'hex'), targetBuf);
        } catch {
          return false;
        }
      })
      .map(sanitizePublicOrder);

    res.json({ orders: mine });
  });

  // Public order creation endpoint (recalculates prices server-side + rate limit)
  app.post('/api/orders', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`order:${ip}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'Terlalu banyak pesanan dikirim dalam waktu singkat. Silakan tunggu sebentar.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const customerName = sanitizeText(body.customerName, 100);
    const customerPhone = sanitizeText(body.customerPhone, 30);
    const deadline = sanitizeText(body.deadline, 80);
    const notes = sanitizeText(body.notes, 500);
    const rawPayment = sanitizeText(body.paymentMethod, 30) as PaymentMethod;
    const paymentMethod: PaymentMethod = ALLOWED_PAYMENTS.includes(rawPayment)
      ? rawPayment
      : 'Transfer Bank';

    if (!customerName) {
      res.status(400).json({ error: 'Nama pemesan wajib diisi.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Keranjang pesanan kosong.' });
      return;
    }

    const store = readPublicStore();
    const productMap = new Map(store.products.map((p) => [p.id, p]));
    const cartInputs: { product: Product; quantity: number; note: string }[] = [];

    for (const rawEntry of rawItems) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const entry = rawEntry as Record<string, unknown>;
      const productId = sanitizeText(entry.productId, 80);
      const qty = Math.max(1, Math.min(1000, Math.floor(Number(entry.quantity) || 1)));
      const note = sanitizeText(entry.note, 240);
      const product = productMap.get(productId);
      if (!product) {
        res.status(400).json({ error: 'Salah satu produk di keranjang tidak ditemukan.' });
        return;
      }
      if (!product.inStock) {
        res.status(400).json({ error: `Paket "${product.name}" sedang habis.` });
        return;
      }
      cartInputs.push({ product, quantity: qty, note });
    }

    if (cartInputs.length === 0) {
      res.status(400).json({ error: 'Tidak ada item valid dalam pesanan.' });
      return;
    }

    const priced = computeOrderTotals(cartInputs, store.settings.discount);
    const resolvedItems: SavedOrder['items'] = priced.lines.map((line) => ({
      productId: line.product.id,
      name: line.product.name,
      quantity: line.quantity,
      unitPrice: line.finalUnit,
      ...(line.finalUnit < line.originalUnit ? { originalUnitPrice: line.originalUnit } : {}),
      subtotal: line.finalSubtotal,
      ...(line.note ? { note: line.note } : {}),
    }));

    const total = priced.total;
    const orderCode = generateOrderCode();

    const lines: string[] = [
      store.settings.greetingText || `Halo ${store.settings.storeName}, saya ingin memesan layanan berikut:`,
      '',
      `*ID Pesanan:* ${orderCode}`,
      '────────────────────────',
      '*Rincian Pesanan:*',
    ];

    priced.lines.forEach((line, index) => {
      const unitLabel =
        line.finalUnit < line.originalUnit
          ? `~${formatRupiahServer(line.originalUnit)}~ ${formatRupiahServer(line.finalUnit)}`
          : formatRupiahServer(line.finalUnit);
      lines.push(
        `${index + 1}. *${line.product.name}*`,
        `   Qty: ${line.quantity} x ${unitLabel} = ${formatRupiahServer(line.finalSubtotal)}`
      );
      if (line.note) {
        lines.push(`   Catatan: ${line.note}`);
      }
    });

    lines.push('────────────────────────');
    if (priced.discountAmount > 0) {
      lines.push(
        `Subtotal Normal: ${formatRupiahServer(priced.subtotal)}`,
        `Diskon (${priced.discountLabel || 'Promo'}): -${formatRupiahServer(priced.discountAmount)}`
      );
    }
    lines.push(
      `*Total Estimasi: ${formatRupiahServer(total)}*`,
      '',
      '*Data Pemesan:*',
      `• Nama: ${customerName}`,
      `• No. WhatsApp: ${customerPhone || '-'}`,
      `• Target Selesai: ${deadline || 'Fleksibel / Konsultasi dulu'}`,
      `• Metode Pembayaran: ${paymentMethod}`
    );
    if (notes) {
      lines.push(`• Catatan Tambahan: ${notes}`);
    }
    lines.push('', 'Mohon info ketersediaan jadwal dan langkah selanjutnya. Terima kasih!');

    const message = lines.join('\n');
    const waUrl = `https://wa.me/${sanitizePhone(store.settings.whatsappNumber)}?text=${encodeURIComponent(message)}`;

    const deviceId = extractDeviceId(req);
    const order: StoredOrder = {
      code: orderCode,
      createdAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      items: resolvedItems,
      ...(priced.discountAmount > 0
        ? {
            subtotal: priced.subtotal,
            discountLabel: priced.discountLabel || 'Promo',
            discountAmount: priced.discountAmount,
          }
        : {}),
      total,
      customerName,
      customerPhone,
      deadline,
      notes,
      paymentMethod,
      status: 'Dalam Antrian',
      message,
      waUrl,
      ...(deviceId ? { deviceHash: hashDeviceId(deviceId) } : {}),
    };

    const priv = readPrivateStore();
    priv.orders = [order, ...priv.orders];
    writePrivateStore(priv);

    // Increment persistent order count for each ordered product
    for (const ordered of resolvedItems) {
      if (!ordered.productId) continue;
      const target = store.products.find((p) => p.id === ordered.productId);
      if (target) {
        target.orderCount = (target.orderCount ?? 0) + ordered.quantity;
      }
    }
    writePublicStore(store);

    res.status(201).json(sanitizePublicOrder(order));
  });

  // Public product order-click counter (persists immediately to store.json)
  app.post('/api/products/:id/order-click', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`orderclick:${ip}`, 60, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Terlalu banyak permintaan. Coba sebentar lagi.' });
      return;
    }

    const targetId = sanitizeText(req.params.id, 100);
    const store = readPublicStore();
    const product = store.products.find((p) => p.id === targetId);
    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }

    product.orderCount = (product.orderCount ?? 0) + 1;
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  // Public customer rating & comment endpoint with anti-spam rate limit & moderation support
  app.post('/api/products/:id/reviews', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`review:${ip}`, 5, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'Batas pengiriman ulasan tercapai. Silakan coba lagi dalam beberapa menit.',
      });
      return;
    }

    const targetId = sanitizeText(req.params.id, 100);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const authorName = sanitizeText(body.authorName, 80);
    const comment = sanitizeText(body.comment, 800);
    const ratingRaw = Number(body.rating);
    const rating = Math.round(ratingRaw);
    const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

    if (!authorName) {
      res.status(400).json({ error: 'Nama pemberi ulasan wajib diisi.' });
      return;
    }
    if (!Number.isFinite(ratingRaw) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating harus dipilih antara 1 sampai 5 bintang.' });
      return;
    }
    if (!comment) {
      res.status(400).json({ error: 'Isi komentar ulasan tidak boleh kosong.' });
      return;
    }
    if (!isValidImageUrl(rawImage)) {
      res.status(400).json({
        error:
          'Format gambar ulasan tidak valid. Gunakan PNG/JPG/WebP/GIF atau URL http/https.',
      });
      return;
    }

    const store = readPublicStore();
    const product = store.products.find((p) => p.id === targetId);
    if (!product) {
      res.status(404).json({ error: 'Paket atau produk tidak ditemukan.' });
      return;
    }

    const pendingModeration = Boolean(store.settings.requireReviewApproval);
    const newReview: ProductReview = {
      id: `rev-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      authorName,
      rating,
      comment,
      ...(rawImage ? { imageUrl: rawImage } : {}),
      createdAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
      approved: !pendingModeration,
    };

    const existingReviews = Array.isArray(product.reviews) ? product.reviews : [];
    product.reviews = [newReview, ...existingReviews].slice(0, 100);
    writePublicStore(store);

    res.status(201).json({
      store: toPublicStorefront(store),
      pendingModeration,
    });
  });

  // Auth status endpoint
  app.get('/api/auth/status', (req, res) => {
    const envOverride = Boolean((process.env.ADMIN_PASSCODE ?? '').trim());
    const priv = readPrivateStore();
    const setupRequired = !envOverride && !priv.adminCredential;
    const authenticated = isTokenValid(extractBearerToken(req));
    res.json({ setupRequired, envOverride, authenticated });
  });

  app.post('/api/auth/setup', (req, res) => {
    const envOverride = Boolean((process.env.ADMIN_PASSCODE ?? '').trim());
    if (envOverride) {
      res.status(409).json({
        error: 'Passcode admin sudah dikunci melalui variabel server ADMIN_PASSCODE.',
      });
      return;
    }

    const priv = readPrivateStore();
    if (priv.adminCredential) {
      res.status(409).json({ error: 'Password admin sudah diatur sebelumnya. Silakan masuk.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6) {
      res.status(400).json({ error: 'Password admin minimal 6 karakter.' });
      return;
    }

    priv.adminCredential = hashPassword(password);
    writePrivateStore(priv);
    const token = issueToken();
    res.status(201).json({ token });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`login:${ip}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Tunggu beberapa menit.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyAdminPassword(password)) {
      res.status(401).json({ error: 'Password admin salah.' });
      return;
    }
    const token = issueToken();
    res.json({ token });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) activeTokens.delete(token);
    res.json({ ok: true });
  });

  // --- Protected Admin Routes ---

  app.put('/api/admin/settings', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const store = readPublicStore();
    store.settings = {
      storeName: sanitizeText(body.storeName, 60) || store.settings.storeName,
      whatsappNumber: sanitizePhone(sanitizeText(body.whatsappNumber, 30)),
      greetingText:
        sanitizeText(body.greetingText, 300) || store.settings.greetingText,
      operatingHours:
        sanitizeText(body.operatingHours, 100) || store.settings.operatingHours,
      locationNote:
        sanitizeText(body.locationNote, 100) || store.settings.locationNote,
      heroHeadline:
        sanitizeText(body.heroHeadline, 140) || store.settings.heroHeadline,
      heroSubheadline:
        sanitizeText(body.heroSubheadline, 360) || store.settings.heroSubheadline,
      email: sanitizeText(body.email, 120),
      address: sanitizeText(body.address, 180),
      instagram: sanitizeSocialUrl(body.instagram),
      tiktok: sanitizeSocialUrl(body.tiktok),
      requireReviewApproval: Boolean(body.requireReviewApproval),
      discount: sanitizeStoreDiscount(
        body.discount !== undefined ? body.discount : store.settings.discount
      ),
    };
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.put('/api/admin/content', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const store = readPublicStore();

    if (Array.isArray(body.faqs)) {
      store.faqs = body.faqs
        .slice(0, 30)
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f) => ({
          id: sanitizeText(f.id, 60) || `faq-${crypto.randomBytes(3).toString('hex')}`,
          question: sanitizeText(f.question, 220),
          answer: sanitizeText(f.answer, 1200),
        }))
        .filter((f) => f.question && f.answer);
    }

    if (body.legal && typeof body.legal === 'object') {
      const legalObj = body.legal as Record<string, unknown>;
      store.legal = {
        terms: sanitizeText(legalObj.terms, 6000) || store.legal.terms,
        privacy: sanitizeText(legalObj.privacy, 6000) || store.legal.privacy,
        refund: sanitizeText(legalObj.refund, 6000) || store.legal.refund,
      };
    }

    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.post('/api/admin/portfolio', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = sanitizeText(body.title, 140);
    const category = sanitizeText(body.category, 60) || 'Karya';
    const summary = sanitizeText(body.summary, 420);
    const resultNote = sanitizeText(body.resultNote, 120);
    const rawImage = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';
    const rawArtwork = sanitizeText(body.artwork, 30) as ArtworkVariant;

    if (!title || !summary) {
      res.status(400).json({ error: 'Judul dan ringkasan portofolio wajib diisi.' });
      return;
    }
    if (!isValidImageUrl(rawImage)) {
      res.status(400).json({ error: 'Format gambar portofolio tidak valid.' });
      return;
    }

    const item: PortfolioItem = {
      id: `porto-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      title,
      category,
      summary,
      resultNote,
      artwork: ALLOWED_ARTWORKS.includes(rawArtwork) ? rawArtwork : 'editing',
      ...(rawImage ? { imageUrl: rawImage } : {}),
    };

    const store = readPublicStore();
    store.portfolio = [item, ...store.portfolio].slice(0, 30);
    writePublicStore(store);
    res.status(201).json(toPublicStorefront(store));
  });

  app.delete('/api/admin/portfolio/:id', requireAdmin, (req, res) => {
    const targetId = sanitizeText(req.params.id, 100);
    const store = readPublicStore();
    const next = store.portfolio.filter((p) => p.id !== targetId);
    if (next.length === store.portfolio.length) {
      res.status(404).json({ error: 'Item portofolio tidak ditemukan.' });
      return;
    }
    store.portfolio = next;
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const name = sanitizeText(req.body?.name, 60);
    if (!name || name.toLowerCase() === 'semua') {
      res.status(400).json({ error: 'Nama kategori tidak valid.' });
      return;
    }
    const store = readPublicStore();
    if (store.categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ error: 'Kategori sudah tersedia.' });
      return;
    }
    store.categories.push(name);
    writePublicStore(store);
    res.status(201).json(toPublicStorefront(store));
  });

  app.delete('/api/admin/categories/:name', requireAdmin, (req, res) => {
    const rawName = decodeURIComponent(req.params.name || '').trim();
    const store = readPublicStore();
    if (store.categories.length <= 1) {
      res.status(400).json({ error: 'Minimal harus ada satu kategori aktif.' });
      return;
    }
    const remaining = store.categories.filter(
      (c) => c.toLowerCase() !== rawName.toLowerCase()
    );
    if (remaining.length === store.categories.length) {
      res.status(404).json({ error: 'Kategori tidak ditemukan.' });
      return;
    }
    const fallbackCategory = remaining[0];
    store.categories = remaining;
    store.products = store.products.map((p) =>
      p.category.toLowerCase() === rawName.toLowerCase()
        ? { ...p, category: fallbackCategory }
        : p
    );
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.post('/api/admin/products', requireAdmin, (req, res) => {
    const { product, error } = normalizeProductInput((req.body ?? {}) as Record<string, unknown>);
    if (error || !product) {
      res.status(400).json({ error: error || 'Data produk tidak valid.' });
      return;
    }
    const store = readPublicStore();
    if (!store.categories.some((c) => c.toLowerCase() === product.category.toLowerCase())) {
      store.categories.push(product.category);
    }
    store.products = [product, ...store.products];
    writePublicStore(store);
    res.status(201).json(toPublicStorefront(store));
  });

  app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
    const targetId = sanitizeText(req.params.id, 100);
    const store = readPublicStore();
    const idx = store.products.findIndex((p) => p.id === targetId);
    if (idx === -1) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    const { product, error } = normalizeProductInput(
      (req.body ?? {}) as Record<string, unknown>,
      targetId
    );
    if (error || !product) {
      res.status(400).json({ error: error || 'Data produk tidak valid.' });
      return;
    }
    if (!store.categories.some((c) => c.toLowerCase() === product.category.toLowerCase())) {
      store.categories.push(product.category);
    }
    store.products[idx] = {
      ...product,
      orderCount: store.products[idx].orderCount ?? 0,
      reviews: store.products[idx].reviews ?? [],
    };
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.patch('/api/admin/products/:id/image', requireAdmin, (req, res) => {
    const targetId = sanitizeText(req.params.id, 100);
    const rawImage = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';

    if (!isValidImageUrl(rawImage)) {
      res.status(400).json({
        error:
          'Format foto katalog tidak valid. Gunakan PNG/JPG/WebP/GIF atau URL http/https.',
      });
      return;
    }

    const store = readPublicStore();
    const product = store.products.find((p) => p.id === targetId);
    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }

    if (rawImage) {
      product.imageUrl = rawImage;
    } else {
      delete product.imageUrl;
    }
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const targetId = sanitizeText(req.params.id, 100);
    const store = readPublicStore();
    const next = store.products.filter((p) => p.id !== targetId);
    if (next.length === store.products.length) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    store.products = next;
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  // Admin review listing & moderation (includes pending reviews)
  app.get('/api/admin/reviews', requireAdmin, (_req, res) => {
    const store = readPublicStore();
    res.json({ reviews: collectAllReviews(store) });
  });

  app.patch('/api/admin/reviews/:productId/:reviewId', requireAdmin, (req, res) => {
    const productId = sanitizeText(req.params.productId, 100);
    const reviewId = sanitizeText(req.params.reviewId, 100);
    const approved = Boolean(req.body?.approved);
    const store = readPublicStore();
    const product = store.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    const review = (product.reviews ?? []).find((r) => r.id === reviewId);
    if (!review) {
      res.status(404).json({ error: 'Ulasan tidak ditemukan.' });
      return;
    }
    review.approved = approved;
    writePublicStore(store);
    res.json({
      reviews: collectAllReviews(store),
      store: toPublicStorefront(store),
    });
  });

  app.delete('/api/admin/reviews/:productId/:reviewId', requireAdmin, (req, res) => {
    const productId = sanitizeText(req.params.productId, 100);
    const reviewId = sanitizeText(req.params.reviewId, 100);
    const store = readPublicStore();
    const product = store.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    const existing = Array.isArray(product.reviews) ? product.reviews : [];
    const nextReviews = existing.filter((r) => r.id !== reviewId);
    if (nextReviews.length === existing.length) {
      res.status(404).json({ error: 'Ulasan tidak ditemukan.' });
      return;
    }
    product.reviews = nextReviews;
    writePublicStore(store);
    res.json({
      reviews: collectAllReviews(store),
      store: toPublicStorefront(store),
    });
  });

  // Admin Event management (includes hidden events)
  app.get('/api/admin/events', requireAdmin, (_req, res) => {
    const store = readPublicStore();
    res.json({ events: store.events ?? [] });
  });

  app.post('/api/admin/events', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = sanitizeText(body.title, 140);
    const caption = sanitizeText(body.caption, 600);
    const mediaType: 'image' | 'video' =
      body.mediaType === 'video' ? 'video' : 'image';
    const mediaUrl = typeof body.mediaUrl === 'string' ? body.mediaUrl.trim() : '';
    const ctaLabel = sanitizeText(body.ctaLabel, 60);
    const ctaUrl = typeof body.ctaUrl === 'string' ? body.ctaUrl.trim() : '';
    const active = typeof body.active === 'boolean' ? body.active : true;

    if (!isValidEventMediaUrl(mediaUrl)) {
      res.status(400).json({
        error:
          'URL atau file media event tidak valid. Unggah gambar/video atau gunakan URL http/https.',
      });
      return;
    }
    if (!isValidCtaUrl(ctaUrl)) {
      res.status(400).json({
        error: 'Link tombol CTA harus berupa URL http/https atau anchor (#...).',
      });
      return;
    }

    const item: EventItem = {
      id: `evt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      title,
      caption,
      mediaType,
      mediaUrl,
      ...(ctaLabel ? { ctaLabel } : {}),
      ...(ctaUrl ? { ctaUrl } : {}),
      active,
      createdAt: new Date().toLocaleString('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    };

    const store = readPublicStore();
    store.events = [item, ...(store.events ?? [])].slice(0, 30);
    writePublicStore(store);
    res.status(201).json({
      events: store.events,
      store: toPublicStorefront(store),
    });
  });

  app.patch('/api/admin/events/:id', requireAdmin, (req, res) => {
    const targetId = sanitizeText(req.params.id, 100);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const store = readPublicStore();
    const events = Array.isArray(store.events) ? store.events : [];
    const target = events.find((e) => e.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Event tidak ditemukan.' });
      return;
    }

    if (typeof body.active === 'boolean') target.active = body.active;
    if (typeof body.title === 'string') target.title = sanitizeText(body.title, 140);
    if (typeof body.caption === 'string') target.caption = sanitizeText(body.caption, 600);
    if (body.mediaType === 'image' || body.mediaType === 'video') {
      target.mediaType = body.mediaType;
    }
    if (typeof body.ctaLabel === 'string') {
      const lbl = sanitizeText(body.ctaLabel, 60);
      if (lbl) target.ctaLabel = lbl;
      else delete target.ctaLabel;
    }
    if (typeof body.ctaUrl === 'string') {
      const url = body.ctaUrl.trim();
      if (!isValidCtaUrl(url)) {
        res.status(400).json({
          error: 'Link tombol CTA harus berupa URL http/https atau anchor (#...).',
        });
        return;
      }
      if (url) target.ctaUrl = url;
      else delete target.ctaUrl;
    }
    if (typeof body.mediaUrl === 'string') {
      const nextUrl = body.mediaUrl.trim();
      if (!isValidEventMediaUrl(nextUrl)) {
        res.status(400).json({ error: 'URL atau file media event tidak valid.' });
        return;
      }
      if (nextUrl !== target.mediaUrl) {
        deleteLocalEventMediaIfOwned(target.mediaUrl);
        target.mediaUrl = nextUrl;
      }
    }

    store.events = events;
    writePublicStore(store);
    res.json({
      events: store.events,
      store: toPublicStorefront(store),
    });
  });

  app.delete('/api/admin/events/:id', requireAdmin, (req, res) => {
    const targetId = sanitizeText(req.params.id, 100);
    const store = readPublicStore();
    const events = Array.isArray(store.events) ? store.events : [];
    const target = events.find((e) => e.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'Event tidak ditemukan.' });
      return;
    }
    deleteLocalEventMediaIfOwned(target.mediaUrl);
    store.events = events.filter((e) => e.id !== targetId);
    writePublicStore(store);
    res.json({
      events: store.events,
      store: toPublicStorefront(store),
    });
  });

  app.post('/api/admin/catalog/reset', requireAdmin, (_req, res) => {
    const store: PublicStoreData = {
      settings: { ...DEFAULT_SETTINGS },
      categories: [...DEFAULT_CATEGORIES],
      products: INITIAL_PRODUCTS.map((p) => ({
        ...p,
        deliverables: [...p.deliverables],
        reviews: [],
      })),
      portfolio: DEFAULT_PORTFOLIO.map((p) => ({ ...p })),
      faqs: DEFAULT_FAQS.map((f) => ({ ...f })),
      legal: { ...DEFAULT_LEGAL },
      events: DEFAULT_EVENTS.map((e) => ({ ...e })),
    };
    writePublicStore(store);
    res.json(toPublicStorefront(store));
  });

  app.get('/api/admin/orders', requireAdmin, (_req, res) => {
    const priv = readPrivateStore();
    res.json({ orders: priv.orders.map(sanitizePublicOrder) });
  });

  app.post('/api/admin/orders/confirm-all', requireAdmin, (_req, res) => {
    const priv = readPrivateStore();
    let confirmedCount = 0;
    for (const order of priv.orders) {
      if (order.status === 'Dalam Antrian' || order.status === 'Baru') {
        order.status = 'Di-ACC';
        confirmedCount += 1;
      }
    }
    if (confirmedCount > 0) {
      writePrivateStore(priv);
    }
    res.json({ confirmedCount, orders: priv.orders.map(sanitizePublicOrder) });
  });

  app.patch('/api/admin/orders/:code', requireAdmin, (req, res) => {
    const targetCode = sanitizeText(req.params.code, 40);
    const nextStatus = sanitizeText(req.body?.status, 20) as OrderStatus;
    if (!ALLOWED_ORDER_STATUSES.includes(nextStatus)) {
      res.status(400).json({ error: 'Status pesanan tidak valid.' });
      return;
    }
    const priv = readPrivateStore();
    const order = priv.orders.find((o) => o.code === targetCode);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }
    order.status = nextStatus;
    writePrivateStore(priv);
    res.json({ orders: priv.orders.map(sanitizePublicOrder) });
  });

  app.get('/api/admin/export', requireAdmin, (_req, res) => {
    const store = readPublicStore();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="aksara-store-backup.json"'
    );
    res.send(JSON.stringify(store, null, 2));
  });

  app.post('/api/admin/import', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawProducts = Array.isArray(body.products) ? body.products : null;
    if (!rawProducts) {
      res.status(400).json({ error: 'Format file backup JSON tidak memiliki daftar products.' });
      return;
    }

    const validatedProducts: Product[] = [];
    for (const rawItem of rawProducts.slice(0, 200)) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const itemObj = rawItem as Record<string, unknown>;
      const existingId = sanitizeText(itemObj.id, 100) || undefined;
      const { product } = normalizeProductInput(itemObj, existingId);
      if (product) {
        if (Array.isArray(itemObj.reviews)) {
          product.reviews = itemObj.reviews
            .slice(0, 100)
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .map((r) => {
              const rating = Math.round(Number(r.rating));
              const authorName = sanitizeText(r.authorName, 80);
              const comment = sanitizeText(r.comment, 800);
              const imageUrl = typeof r.imageUrl === 'string' ? r.imageUrl.trim() : '';
              if (!authorName || !comment || !Number.isFinite(rating) || rating < 1 || rating > 5) {
                return null;
              }
              const validImg = isValidImageUrl(imageUrl) ? imageUrl : '';
              return {
                id: sanitizeText(r.id, 80) || `rev-${crypto.randomBytes(4).toString('hex')}`,
                authorName,
                rating,
                comment,
                ...(validImg ? { imageUrl: validImg } : {}),
                createdAt: sanitizeText(r.createdAt, 40) || 'Tercatat',
                approved: r.approved !== false,
              } as ProductReview;
            })
            .filter((r): r is ProductReview => r !== null);
        }
        product.orderCount = Math.max(0, Math.floor(Number(itemObj.orderCount) || 0));
        validatedProducts.push(product);
      }
    }

    if (validatedProducts.length === 0) {
      res.status(400).json({ error: 'Tidak ada produk valid di dalam file backup.' });
      return;
    }

    const current = readPublicStore();
    const rawSettings = (body.settings ?? {}) as Record<string, unknown>;
    const rawCategories = Array.isArray(body.categories)
      ? body.categories.map((c) => sanitizeText(c, 60)).filter(Boolean)
      : [];
    const mergedCategories = Array.from(
      new Set([
        ...rawCategories,
        ...validatedProducts.map((p) => p.category),
      ])
    );

    const nextPortfolio = Array.isArray(body.portfolio)
      ? body.portfolio
          .slice(0, 30)
          .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
          .map((p) => {
            const img = typeof p.imageUrl === 'string' ? p.imageUrl.trim() : '';
            const rawArt = sanitizeText(p.artwork, 30) as ArtworkVariant;
            return {
              id: sanitizeText(p.id, 80) || `porto-${crypto.randomBytes(3).toString('hex')}`,
              title: sanitizeText(p.title, 140),
              category: sanitizeText(p.category, 60) || 'Karya',
              summary: sanitizeText(p.summary, 420),
              resultNote: sanitizeText(p.resultNote, 120),
              artwork: ALLOWED_ARTWORKS.includes(rawArt) ? rawArt : 'editing',
              ...(isValidImageUrl(img) && img ? { imageUrl: img } : {}),
            } as PortfolioItem;
          })
          .filter((p) => p.title && p.summary)
      : current.portfolio;

    const nextFaqs = Array.isArray(body.faqs)
      ? body.faqs
          .slice(0, 30)
          .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
          .map((f) => ({
            id: sanitizeText(f.id, 60) || `faq-${crypto.randomBytes(3).toString('hex')}`,
            question: sanitizeText(f.question, 220),
            answer: sanitizeText(f.answer, 1200),
          }))
          .filter((f) => f.question && f.answer)
      : current.faqs;

    const rawLegal = (body.legal ?? {}) as Record<string, unknown>;
    const nextStore: PublicStoreData = {
      settings: {
        storeName: sanitizeText(rawSettings.storeName, 60) || current.settings.storeName,
        whatsappNumber: sanitizePhone(
          sanitizeText(rawSettings.whatsappNumber, 30) || current.settings.whatsappNumber
        ),
        greetingText:
          sanitizeText(rawSettings.greetingText, 300) || current.settings.greetingText,
        operatingHours:
          sanitizeText(rawSettings.operatingHours, 100) || current.settings.operatingHours,
        locationNote:
          sanitizeText(rawSettings.locationNote, 100) || current.settings.locationNote,
        heroHeadline:
          sanitizeText(rawSettings.heroHeadline, 140) || current.settings.heroHeadline,
        heroSubheadline:
          sanitizeText(rawSettings.heroSubheadline, 360) || current.settings.heroSubheadline,
        email: sanitizeText(rawSettings.email, 120) || current.settings.email,
        address: sanitizeText(rawSettings.address, 180) || current.settings.address,
        instagram: sanitizeSocialUrl(rawSettings.instagram) || current.settings.instagram,
        tiktok: sanitizeSocialUrl(rawSettings.tiktok) || current.settings.tiktok,
        requireReviewApproval:
          typeof rawSettings.requireReviewApproval === 'boolean'
            ? rawSettings.requireReviewApproval
            : current.settings.requireReviewApproval,
        discount: sanitizeStoreDiscount(
          rawSettings.discount !== undefined
            ? rawSettings.discount
            : current.settings.discount
        ),
      },
      categories: mergedCategories.length > 0 ? mergedCategories : [...DEFAULT_CATEGORIES],
      products: validatedProducts,
      portfolio: nextPortfolio,
      faqs: nextFaqs,
      legal: {
        terms: sanitizeText(rawLegal.terms, 6000) || current.legal.terms,
        privacy: sanitizeText(rawLegal.privacy, 6000) || current.legal.privacy,
        refund: sanitizeText(rawLegal.refund, 6000) || current.legal.refund,
      },
      events: Array.isArray(body.events)
        ? body.events
            .slice(0, 30)
            .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
            .map((e) => {
              const mediaUrl = typeof e.mediaUrl === 'string' ? e.mediaUrl.trim() : '';
              if (!isValidEventMediaUrl(mediaUrl)) return null;
              const ctaUrl = typeof e.ctaUrl === 'string' ? e.ctaUrl.trim() : '';
              const validCta = isValidCtaUrl(ctaUrl) ? ctaUrl : '';
              const ctaLabel = sanitizeText(e.ctaLabel, 60);
              return {
                id: sanitizeText(e.id, 80) || `evt-${crypto.randomBytes(3).toString('hex')}`,
                title: sanitizeText(e.title, 140),
                caption: sanitizeText(e.caption, 600),
                mediaType: e.mediaType === 'video' ? 'video' : 'image',
                mediaUrl,
                ...(ctaLabel ? { ctaLabel } : {}),
                ...(validCta ? { ctaUrl: validCta } : {}),
                active: typeof e.active === 'boolean' ? e.active : true,
                createdAt: sanitizeText(e.createdAt, 40) || 'Tercatat',
              } as EventItem;
            })
            .filter((e): e is EventItem => e !== null)
        : current.events ?? [],
    };
    writePublicStore(nextStore);
    res.json(toPublicStorefront(nextStore));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AKSARA.ID server berjalan di http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});

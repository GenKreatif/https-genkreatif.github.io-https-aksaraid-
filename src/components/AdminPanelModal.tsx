import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  ImagePlus,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AdminReviewEntry,
  ArtworkVariant,
  EventItem,
  FaqItem,
  LegalDocs,
  OrderStatus,
  Product,
  SavedOrder,
  StoreDiscount,
  StorefrontPayload,
  StoreSettings,
} from '../types';
import {
  confirmAllQueuedOrders,
  createCategory,
  createEventItem,
  createProduct,
  deleteCategory,
  deleteEventItem,
  deleteProduct,
  deleteProductReview,
  exportStoreBackup,
  fetchAdminEvents,
  fetchAdminOrders,
  fetchAdminReviews,
  fetchAuthStatus,
  importStoreBackup,
  loginAdmin,
  logoutAdmin,
  resetCatalog,
  setupAdminPassword,
  subscribeAdminOrders,
  updateContentDocs,
  updateEventItem,
  updateOrderStatus,
  updateProduct,
  updateProductImage,
  updateReviewApproval,
  updateStoreSettings,
  uploadEventMedia,
} from '../utils/api';
import { isStaticModeEnv } from '../utils/staticStore';
import {
  DEFAULT_STORE_DISCOUNT,
  getProductPricing,
  sanitizeProductDiscountPercent,
  sanitizeStoreDiscount,
} from '../utils/discount';
import { extractFriendlyError } from '../utils/errors';
import { processUploadedImage } from '../utils/imageUpload';
import {
  diagnoseImageUrl,
  normalizeExternalImageUrl,
  resolveImageUrl,
} from '../utils/imageUrl';
import {
  buildConsultationMessage,
  buildWhatsAppUrl,
  formatDisplayPhone,
  formatRupiah,
  sanitizePhone,
} from '../utils/whatsapp';
import { computeRatingStats, StarRatingDisplay } from './StarRating';

interface AdminPanelModalProps {
  store: StorefrontPayload;
  token: string | null;
  onTokenChange: (nextToken: string | null) => void;
  onStoreChange: (nextStore: StorefrontPayload) => void;
  onClose: () => void;
}

type AdminTab =
  | 'products'
  | 'events'
  | 'discounts'
  | 'categories'
  | 'content'
  | 'reviews'
  | 'orders'
  | 'settings'
  | 'backup';

const ARTWORK_OPTIONS: { value: ArtworkVariant; label: string }[] = [
  { value: 'editing', label: 'Naskah & Pena' },
  { value: 'layout', label: 'Layout Dokumen' },
  { value: 'journal', label: 'Buku Terbuka' },
  { value: 'slides', label: 'Slide Presentasi' },
  { value: 'copywriting', label: 'Artikel Web' },
  { value: 'infographic', label: 'Infografis Data' },
  { value: 'cv', label: 'Dokumen CV' },
  { value: 'proposal', label: 'Proposal Bisnis' },
  { value: 'template', label: 'Bundel Template' },
];

const ORDER_STATUSES: OrderStatus[] = [
  'Dalam Antrian',
  'Di-ACC',
  'Diproses',
  'Selesai',
  'Dibatalkan',
  'Baru',
];

interface ProductDraft {
  id?: string;
  name: string;
  category: string;
  price: string;
  unit: string;
  turnaround: string;
  revisions: string;
  shortDescription: string;
  fullDescription: string;
  deliverablesText: string;
  artwork: ArtworkVariant;
  imageUrl: string;
  highlight: string;
  discountPercent: string;
  inStock: boolean;
}

function emptyDraft(defaultCategory: string): ProductDraft {
  return {
    name: '',
    category: defaultCategory || 'Umum',
    price: '',
    unit: 'paket',
    turnaround: '1–2 hari',
    revisions: 'Gratis 1x revisi',
    shortDescription: '',
    fullDescription: '',
    deliverablesText: '',
    artwork: 'editing',
    imageUrl: '',
    highlight: '',
    discountPercent: '',
    inStock: true,
  };
}

function productToDraft(p: Product): ProductDraft {
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    price: String(p.price),
    unit: p.unit,
    turnaround: p.turnaround,
    revisions: p.revisions,
    shortDescription: p.shortDescription,
    fullDescription: p.fullDescription,
    deliverablesText: p.deliverables.join('\n'),
    artwork: p.artwork,
    imageUrl: p.imageUrl ?? '',
    highlight: p.highlight ?? '',
    discountPercent: p.discountPercent ? String(p.discountPercent) : '',
    inStock: p.inStock,
  };
}

export function AdminPanelModal({
  store,
  token,
  onTokenChange,
  onStoreChange,
  onClose,
}: AdminPanelModalProps) {
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authStatusLoading, setAuthStatusLoading] = useState(!token);
  const [setupRequired, setSetupRequired] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('products');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Products state
  const [productSearch, setProductSearch] = useState('');
  const [editingDraft, setEditingDraft] = useState<ProductDraft | null>(null);

  // Categories state
  const [newCategoryName, setNewCategoryName] = useState('');

  // FAQ & Legal CMS state
  const [faqsDraft, setFaqsDraft] = useState<FaqItem[]>(store.faqs);
  const [legalDraft, setLegalDraft] = useState<LegalDocs>(store.legal);
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');

  // Reviews moderation state
  const [adminReviews, setAdminReviews] = useState<AdminReviewEntry[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<SavedOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [updatingOrderCode, setUpdatingOrderCode] = useState<string | null>(null);
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'Semua' | 'Dalam Antrian' | 'Di-ACC' | 'Diproses' | 'Selesai' | 'Dibatalkan'
  >('Semua');
  const [orderFeedback, setOrderFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Events state
  const [adminEvents, setAdminEvents] = useState<EventItem[]>(store.events ?? []);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventCaption, setEventCaption] = useState('');
  const [eventMediaUrl, setEventMediaUrl] = useState('');
  const [eventMediaType, setEventMediaType] = useState<'image' | 'video'>('image');
  const [eventCtaLabel, setEventCtaLabel] = useState('');
  const [eventCtaUrl, setEventCtaUrl] = useState('');
  const [eventActive, setEventActive] = useState(true);
  const [eventUploading, setEventUploading] = useState(false);
  const [eventUploadProgress, setEventUploadProgress] = useState<{
    loaded: number;
    total: number;
    percent: number;
  } | null>(null);
  const eventFileInputRef = useRef<HTMLInputElement | null>(null);

  // Settings & Discount state
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(store.settings);
  const [discountDraft, setDiscountDraft] = useState<StoreDiscount>(() =>
    store.settings.discount
      ? { ...DEFAULT_STORE_DISCOUNT, ...store.settings.discount }
      : { ...DEFAULT_STORE_DISCOUNT }
  );

  // File refs
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [quickPhotoTargetId, setQuickPhotoTargetId] = useState<string | null>(null);

  useEffect(() => {
    setSettingsDraft(store.settings);
    setDiscountDraft(
      store.settings.discount
        ? { ...DEFAULT_STORE_DISCOUNT, ...store.settings.discount }
        : { ...DEFAULT_STORE_DISCOUNT }
    );
  }, [store.settings]);

  useEffect(() => {
    setFaqsDraft(store.faqs);
    setLegalDraft(store.legal);
  }, [store.faqs, store.legal]);

  useEffect(() => {
    if (token) {
      setAuthStatusLoading(false);
      return;
    }
    let active = true;
    setAuthStatusLoading(true);
    fetchAuthStatus(null)
      .then((status) => {
        if (!active) return;
        setSetupRequired(Boolean(status.setupRequired));
      })
      .catch(() => {
        if (!active) return;
        setSetupRequired(false);
      })
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) {
      setOrders([]);
      return;
    }
    if (activeTab !== 'orders') return;
    let active = true;
    setOrdersLoading(true);
    const unsubscribe = subscribeAdminOrders(
      token,
      (list) => {
        if (!active) return;
        setOrders(list);
        setOrdersLoading(false);
      },
      (err: unknown) => {
        if (!active) return;
        setOrdersLoading(false);
        showNotice('err', extractFriendlyError(err, 'Gagal memuat pesanan.'));
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [token, activeTab]);

  useEffect(() => {
    if (!token || activeTab !== 'reviews') return;
    let active = true;
    setReviewsLoading(true);
    fetchAdminReviews(token)
      .then((res) => {
        if (active) setAdminReviews(res.reviews);
      })
      .catch((err: unknown) => {
        if (active) {
          showNotice('err', extractFriendlyError(err, 'Gagal memuat ulasan.'));
        }
      })
      .finally(() => {
        if (active) setReviewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, activeTab]);

  useEffect(() => {
    if (!token || activeTab !== 'events') return;
    let active = true;
    setEventsLoading(true);
    fetchAdminEvents(token)
      .then((res) => {
        if (active) setAdminEvents(res.events);
      })
      .catch((err: unknown) => {
        if (active) {
          showNotice('err', extractFriendlyError(err, 'Gagal memuat daftar event.'));
        }
      })
      .finally(() => {
        if (active) setEventsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, activeTab]);

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  const readValidatedImage = async (
    file: File | undefined,
    onLoaded: (dataUrl: string) => void
  ) => {
    if (!file) return;
    try {
      const processed = await processUploadedImage(file);
      onLoaded(processed);
    } catch (err) {
      showNotice(
        'err',
        err instanceof Error ? err.message : 'Pilih file gambar PNG, JPG, WebP, atau GIF.'
      );
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const cleanPassword = passwordInput.trim();
    if (!cleanPassword) {
      setAuthError('Mohon masukkan password admin.');
      return;
    }
    if (setupRequired) {
      if (cleanPassword.length < 6) {
        setAuthError('Password admin minimal 6 karakter.');
        return;
      }
      if (cleanPassword !== confirmPasswordInput.trim()) {
        setAuthError('Konfirmasi password tidak cocok.');
        return;
      }
    }
    setAuthLoading(true);
    try {
      const res = setupRequired
        ? await setupAdminPassword(cleanPassword)
        : await loginAdmin(cleanPassword);
      setPasswordInput('');
      setConfirmPasswordInput('');
      setSetupRequired(false);
      onTokenChange(res.token);
      showNotice(
        'ok',
        setupRequired
          ? 'Password admin berhasil dibuat dan Anda sudah masuk.'
          : 'Berhasil masuk ke Panel Admin.'
      );
    } catch (err: unknown) {
      setAuthError(
        extractFriendlyError(
          err,
          setupRequired ? 'Gagal membuat password admin.' : 'Password admin salah.'
        )
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await logoutAdmin(token);
      } catch {
        // Ignore network errors on logout
      }
    }
    onTokenChange(null);
    setOrders([]);
    setAdminReviews([]);
    setAdminEvents([]);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingDraft) return;
    const priceNum = Number(editingDraft.price.replace(/\D/g, ''));
    if (!editingDraft.name.trim() || !Number.isFinite(priceNum) || priceNum < 0) {
      showNotice('err', 'Nama produk dan harga yang valid wajib diisi.');
      return;
    }
    const payload: Omit<Product, 'id'> = {
      name: editingDraft.name.trim(),
      category: editingDraft.category.trim() || store.categories[0] || 'Umum',
      price: priceNum,
      unit: editingDraft.unit.trim() || 'paket',
      turnaround: editingDraft.turnaround.trim() || '1–2 hari',
      revisions: editingDraft.revisions.trim() || 'Gratis 1x revisi',
      shortDescription: editingDraft.shortDescription.trim(),
      fullDescription: editingDraft.fullDescription.trim(),
      deliverables: editingDraft.deliverablesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      artwork: editingDraft.artwork,
      ...(editingDraft.imageUrl.trim()
        ? { imageUrl: normalizeExternalImageUrl(editingDraft.imageUrl) }
        : {}),
      ...(editingDraft.highlight.trim() ? { highlight: editingDraft.highlight.trim() } : {}),
      ...(sanitizeProductDiscountPercent(editingDraft.discountPercent) !== undefined
        ? { discountPercent: sanitizeProductDiscountPercent(editingDraft.discountPercent) }
        : {}),
      inStock: editingDraft.inStock,
    };

    setBusy(true);
    try {
      const next = editingDraft.id
        ? await updateProduct(token, editingDraft.id, payload)
        : await createProduct(token, payload);
      onStoreChange(next);
      setEditingDraft(null);
      showNotice(
        'ok',
        editingDraft.id
          ? 'Perubahan produk disimpan ke server.'
          : 'Produk baru berhasil ditambahkan.'
      );
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menyimpan produk.'));
    } finally {
      setBusy(false);
    }
  };

  const handleQuickPhotoUpload = (file: File | undefined) => {
    if (!token || !quickPhotoTargetId) return;
    const targetId = quickPhotoTargetId;
    readValidatedImage(file, async (dataUrl) => {
      setBusy(true);
      try {
        const next = await updateProductImage(token, targetId, dataUrl);
        onStoreChange(next);
        showNotice('ok', 'Foto katalog berhasil diperbarui.');
      } catch (err: unknown) {
        showNotice('err', extractFriendlyError(err, 'Gagal memperbarui foto.'));
      } finally {
        setBusy(false);
        setQuickPhotoTargetId(null);
        if (quickPhotoInputRef.current) quickPhotoInputRef.current.value = '';
      }
    });
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!token) return;
    setBusy(true);
    try {
      const next = await deleteProduct(token, product.id);
      onStoreChange(next);
      showNotice('ok', `"${product.name}" dihapus dari katalog.`);
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menghapus produk.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newCategoryName.trim()) return;
    setBusy(true);
    try {
      const next = await createCategory(token, newCategoryName.trim());
      onStoreChange(next);
      setNewCategoryName('');
      showNotice('ok', 'Kategori baru berhasil ditambahkan.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menambah kategori.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCategory = async (cat: string) => {
    if (!token) return;
    setBusy(true);
    try {
      const next = await deleteCategory(token, cat);
      onStoreChange(next);
      showNotice('ok', `Kategori "${cat}" dihapus.`);
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menghapus kategori.'));
    } finally {
      setBusy(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes >= 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  const handleEventFileSelect = async (file: File | undefined) => {
    if (!file || !token) return;
    setEventUploading(true);
    setEventUploadProgress({ loaded: 0, total: file.size, percent: 0 });
    try {
      const uploaded = await uploadEventMedia(token, file, (progress) => {
        setEventUploadProgress(progress);
      });
      setEventMediaUrl(uploaded.mediaUrl);
      setEventMediaType(uploaded.mediaType);
      showNotice(
        'ok',
        `${uploaded.mediaType === 'video' ? 'Video' : 'Gambar'} event berhasil diunggah (${formatFileSize(uploaded.fileSize)}). Klik Publikasikan Event untuk menayangkan.`
      );
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal mengunggah media event.'));
    } finally {
      setEventUploading(false);
      setEventUploadProgress(null);
      if (eventFileInputRef.current) eventFileInputRef.current.value = '';
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const cleanMediaUrl = eventMediaUrl.trim();
    if (!cleanMediaUrl) {
      showNotice('err', 'Unggah gambar/video event atau masukkan tautan media terlebih dahulu.');
      return;
    }
    setBusy(true);
    try {
      const res = await createEventItem(token, {
        title: eventTitle.trim(),
        caption: eventCaption.trim(),
        mediaType: eventMediaType,
        mediaUrl: cleanMediaUrl,
        ...(eventCtaLabel.trim() ? { ctaLabel: eventCtaLabel.trim() } : {}),
        ...(eventCtaUrl.trim() ? { ctaUrl: eventCtaUrl.trim() } : {}),
        active: eventActive,
      });
      setAdminEvents(res.events);
      onStoreChange(res.store);
      setEventTitle('');
      setEventCaption('');
      setEventMediaUrl('');
      setEventMediaType('image');
      setEventCtaLabel('');
      setEventCtaUrl('');
      setEventActive(true);
      showNotice(
        'ok',
        eventActive
          ? 'Event berhasil dipublikasikan dan langsung tampil di atas website.'
          : 'Event disimpan sebagai tersembunyi.'
      );
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menyimpan event.'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEventActive = async (ev: EventItem) => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await updateEventItem(token, ev.id, { active: !ev.active });
      setAdminEvents(res.events);
      onStoreChange(res.store);
      showNotice(
        'ok',
        !ev.active
          ? 'Event diaktifkan dan tampil di atas website.'
          : 'Event disembunyikan dari halaman utama.'
      );
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal memperbarui status event.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvent = async (ev: EventItem) => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await deleteEventItem(token, ev.id);
      setAdminEvents(res.events);
      onStoreChange(res.store);
      showNotice('ok', 'Event berhasil dihapus.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menghapus event.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const next = await updateContentDocs(token, {
        faqs: faqsDraft,
        legal: legalDraft,
      });
      onStoreChange(next);
      showNotice('ok', 'FAQ & dokumen kebijakan resmi berhasil disimpan.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menyimpan konten.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAddFaqItem = () => {
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
    setFaqsDraft((prev) => [
      ...prev,
      {
        id: `faq-${Date.now().toString(36)}`,
        question: newFaqQ.trim(),
        answer: newFaqA.trim(),
      },
    ]);
    setNewFaqQ('');
    setNewFaqA('');
  };

  const handleToggleReviewApproval = async (
    productId: string,
    reviewId: string,
    approved: boolean
  ) => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await updateReviewApproval(token, productId, reviewId, approved);
      setAdminReviews(res.reviews);
      onStoreChange(res.store);
      showNotice('ok', approved ? 'Ulasan disetujui dan tayang publik.' : 'Ulasan disembunyikan.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal memperbarui ulasan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReview = async (productId: string, reviewId: string) => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await deleteProductReview(token, productId, reviewId);
      setAdminReviews(res.reviews);
      onStoreChange(res.store);
      showNotice('ok', 'Ulasan berhasil dihapus.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menghapus ulasan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshOrders = async () => {
    if (!token) return;
    setOrdersLoading(true);
    setOrderFeedback(null);
    try {
      const res = await fetchAdminOrders(token);
      setOrders(res.orders);
    } catch (err: unknown) {
      const msg = extractFriendlyError(err, 'Gagal memuat pesanan.');
      setOrderFeedback({ type: 'err', text: msg });
      showNotice('err', msg);
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleOrderStatusChange = async (code: string, status: OrderStatus) => {
    if (!token) return;
    setUpdatingOrderCode(code);
    setOrderFeedback(null);
    try {
      const res = await updateOrderStatus(token, code, status);
      setOrders(res.orders);
      const okMsg =
        status === 'Di-ACC'
          ? `Pesanan ${code} berhasil di-ACC!`
          : `Status pesanan ${code} diperbarui menjadi ${status}.`;
      setOrderFeedback({ type: 'ok', text: okMsg });
      showNotice('ok', okMsg);
    } catch (err: unknown) {
      const errMsg = extractFriendlyError(err, 'Gagal mengonfirmasi pesanan.');
      setOrderFeedback({ type: 'err', text: errMsg });
      showNotice('err', errMsg);
    } finally {
      setUpdatingOrderCode(null);
    }
  };

  const handleConfirmAllQueued = async () => {
    if (!token) return;
    setBulkConfirming(true);
    setOrderFeedback(null);
    try {
      const res = await confirmAllQueuedOrders(token);
      setOrders(res.orders);
      const okMsg =
        res.confirmedCount > 0
          ? `Berhasil mengonfirmasi (ACC) ${res.confirmedCount} pesanan sekaligus!`
          : 'Tidak ada pesanan yang menunggu antrian.';
      setOrderFeedback({ type: 'ok', text: okMsg });
      showNotice('ok', okMsg);
    } catch (err: unknown) {
      const errMsg = extractFriendlyError(err, 'Gagal mengonfirmasi semua pesanan.');
      setOrderFeedback({ type: 'err', text: errMsg });
      showNotice('err', errMsg);
    } finally {
      setBulkConfirming(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    try {
      const next = await updateStoreSettings(token, {
        ...settingsDraft,
        whatsappNumber: sanitizePhone(settingsDraft.whatsappNumber),
        discount: sanitizeStoreDiscount(store.settings.discount),
      });
      onStoreChange(next);
      showNotice('ok', 'Pengaturan toko, kontak resmi & WhatsApp tersimpan.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menyimpan pengaturan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const normalized = sanitizeStoreDiscount(discountDraft);
    if (discountDraft.enabled && normalized.value <= 0) {
      showNotice('err', 'Masukkan nilai diskon lebih dari 0.');
      return;
    }
    setBusy(true);
    try {
      const next = await updateStoreSettings(token, {
        ...store.settings,
        whatsappNumber: sanitizePhone(store.settings.whatsappNumber),
        discount: normalized,
      });
      onStoreChange(next);
      setDiscountDraft(normalized);
      showNotice(
        'ok',
        normalized.enabled
          ? `Diskon "${normalized.label || 'Promo Toko'}" aktif dan langsung tampil di katalog.`
          : 'Diskon promo toko disimpan (saat ini nonaktif).'
      );
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal menyimpan pengaturan diskon.'));
    } finally {
      setBusy(false);
    }
  };

  const handleResetCatalog = async () => {
    if (!token) return;
    setBusy(true);
    try {
      const next = await resetCatalog(token);
      onStoreChange(next);
      showNotice('ok', 'Katalog & konten dikembalikan ke pengaturan default.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal mereset katalog.'));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (!token) return;
    try {
      const blob = await exportStoreBackup(token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'aksara-store-backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice('ok', 'File backup katalog berhasil diunduh.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'Gagal mengekspor backup.'));
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file || !token) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const next = await importStoreBackup(token, parsed);
      onStoreChange(next);
      showNotice('ok', 'Backup katalog berhasil dipulihkan ke server.');
    } catch (err: unknown) {
      showNotice('err', extractFriendlyError(err, 'File backup JSON tidak valid.'));
    } finally {
      setBusy(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const filteredProducts = store.products.filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const cleanWa = sanitizePhone(settingsDraft.whatsappNumber);
  const testWaUrl = buildWhatsAppUrl(
    cleanWa,
    buildConsultationMessage({ ...settingsDraft, whatsappNumber: cleanWa })
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#051326]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Lock className="h-4 w-4 shrink-0 text-[#B38118]" aria-hidden="true" />
            <h2
              id="admin-panel-title"
              className="truncate font-display text-lg font-bold text-[#0B1B33]"
            >
              Panel Admin — Kelola Toko
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {token && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-3 py-1.5 text-xs font-medium text-[#0B1B33] hover:bg-[#F8FAFC] cursor-pointer whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel admin"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52607A] hover:bg-[#F1F5F9] hover:text-[#0B1B33] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Auth Gate — Server Password Login / First-Run Setup */}
        {!token ? (
          <div className="flex flex-1 items-center justify-center overflow-y-auto p-6 sm:p-10">
            <form
              onSubmit={(e) => void handlePasswordSubmit(e)}
              className="w-full max-w-md space-y-5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6"
            >
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B1B33]">
                  {setupRequired ? 'Buat Password Admin Pertama' : 'Masuk ke Panel Admin'}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4E5E77]">
                  {setupRequired
                    ? 'Atur password admin sekali saja (minimal 6 karakter). Setelah itu hanya Anda yang bisa menambah produk, meng-ACC pesanan, dan mengelola ulasan.'
                    : 'Masukkan password admin untuk menambah produk, meng-ACC pesanan, dan mengelola ulasan agar langsung terlihat oleh semua pengunjung.'}
                </p>
              </div>

              {authStatusLoading ? (
                <p className="py-4 text-center text-sm text-[#52607A]">
                  Memeriksa status keamanan server...
                </p>
              ) : (
                <>
                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">
                      {setupRequired ? 'Password Admin Baru' : 'Password Admin'}
                    </span>
                    <input
                      type="password"
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      autoComplete={setupRequired ? 'new-password' : 'current-password'}
                      autoFocus
                      placeholder={setupRequired ? 'Minimal 6 karakter' : 'Masukkan password admin'}
                      className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>

                  {setupRequired && (
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Konfirmasi Password</span>
                      <input
                        type="password"
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        autoComplete="new-password"
                        placeholder="Ulangi password admin"
                        className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                  )}

                  {authError && (
                    <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#071A36] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                  >
                    <Lock className="h-4 w-4 text-[#F2C450]" aria-hidden="true" />
                    <span>
                      {authLoading
                        ? 'Memverifikasi...'
                        : setupRequired
                          ? 'Simpan Password & Masuk'
                          : 'Masuk ke Panel Admin'}
                    </span>
                  </button>
                </>
              )}
            </form>
          </div>
        ) : (
          <>
            {/* Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-3">
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F1F5F9] p-1">
                {(
                  [
                    { id: 'products', label: `Produk (${store.products.length})` },
                    {
                      id: 'events',
                      label:
                        adminEvents.length > 0
                          ? `Event (${adminEvents.length})`
                          : (store.events?.length ?? 0) > 0
                            ? `Event (${store.events?.length})`
                            : 'Event',
                    },
                    {
                      id: 'discounts',
                      label: store.settings.discount?.enabled
                        ? store.settings.discount.type === 'percent'
                          ? `Diskon (${store.settings.discount.value}%)`
                          : 'Diskon (Aktif)'
                        : 'Diskon',
                    },
                    { id: 'categories', label: 'Kategori' },
                    { id: 'content', label: 'FAQ & Legal' },
                    { id: 'reviews', label: 'Ulasan' },
                    {
                      id: 'orders',
                      label: (() => {
                        const queuedCount = orders.filter(
                          (o) => o.status === 'Dalam Antrian' || o.status === 'Baru'
                        ).length;
                        return queuedCount > 0
                          ? `Pesanan (${queuedCount})`
                          : orders.length > 0
                            ? `Pesanan (${orders.length})`
                            : 'Pesanan';
                      })(),
                    },
                    { id: 'settings', label: 'Kontak & WA' },
                    { id: 'backup', label: 'Backup' },
                  ] as { id: AdminTab; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setEditingDraft(null);
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-white text-[#0B1B33] shadow-xs'
                        : 'text-[#52607A] hover:text-[#0B1B33]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {notice && (
                <p
                  className={`text-xs font-medium ${
                    notice.type === 'ok' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {notice.text}
                </p>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {/* TAB: PRODUCTS LIST */}
              {activeTab === 'products' && !editingDraft && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative w-full sm:w-72">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Cari produk untuk diedit..."
                        className="min-h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-3 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={quickPhotoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => handleQuickPhotoUpload(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        onClick={() => setEditingDraft(emptyDraft(store.categories[0] || 'Umum'))}
                        className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#071A36] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Tambah Produk Baru</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#52607A]">
                          <tr>
                            <th className="px-4 py-3">Produk / Jasa</th>
                            <th className="px-4 py-3">Kategori</th>
                            <th className="px-4 py-3 text-right">Harga</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {filteredProducts.map((item) => (
                            <tr key={item.id} className="hover:bg-[#F8FAFC]">
                              <td className="px-4 py-3 font-medium text-[#0B1B33]">
                                <div className="flex items-center gap-3">
                                  {item.imageUrl ? (
                                    <img
                                      src={resolveImageUrl(item.imageUrl)}
                                      alt={item.name}
                                      referrerPolicy="no-referrer"
                                      className="h-9 w-12 rounded object-cover shrink-0 border border-[#E2E8F0]"
                                    />
                                  ) : (
                                    <div className="h-9 w-12 rounded bg-[#071A36] text-[10px] font-bold text-[#F2C450] flex items-center justify-center shrink-0">
                                      {item.name.slice(0, 2).toUpperCase()}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold">{item.name}</p>
                                    <p className="truncate text-xs font-normal text-[#52607A] tabular-nums">
                                      {item.unit} · {item.turnaround} ·{' '}
                                      <strong className="font-semibold text-[#0B1B33]">
                                        {item.orderCount ?? 0} dipesan
                                      </strong>
                                      {(item.reviews?.length ?? 0) > 0 && (
                                        <>
                                          {' · '}★ {computeRatingStats(item.reviews).average.toFixed(1)} (
                                          {item.reviews?.length})
                                        </>
                                      )}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-[#4E5E77] whitespace-nowrap">
                                {item.category}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#0B1B33] whitespace-nowrap">
                                {(() => {
                                  const pr = getProductPricing(item, store.settings.discount);
                                  if (!pr.hasDiscount) return formatRupiah(item.price);
                                  return (
                                    <div className="leading-tight">
                                      <p className="text-[11px] font-normal text-[#94A3B8] line-through">
                                        {formatRupiah(pr.originalUnit)}
                                      </p>
                                      <p className="text-[#0B1B33]">
                                        {formatRupiah(pr.finalUnit)}{' '}
                                        <span className="text-[11px] font-bold text-[#B91C1C]">
                                          -{pr.discountPercent}%
                                        </span>
                                      </p>
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap text-xs font-medium">
                                <span className={item.inStock ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                                  {item.inStock ? 'Tersedia' : 'Habis'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setQuickPhotoTargetId(item.id);
                                      quickPhotoInputRef.current?.click();
                                    }}
                                    aria-label={`Ganti foto ${item.name}`}
                                    title="Ganti foto katalog"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#B38118] hover:bg-[#FEF3C7] cursor-pointer"
                                  >
                                    <ImagePlus className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingDraft(productToDraft(item))}
                                    aria-label={`Edit ${item.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#0B1B33] hover:bg-[#E2E8F0] cursor-pointer"
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingDraft({
                                        ...productToDraft(item),
                                        id: undefined,
                                        name: `${item.name} (Salinan)`,
                                      })
                                    }
                                    aria-label={`Duplikat ${item.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#52607A] hover:bg-[#E2E8F0] cursor-pointer"
                                  >
                                    <Copy className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteProduct(item)}
                                    aria-label={`Hapus ${item.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* PRODUCT EDITOR FORM */}
              {activeTab === 'products' && editingDraft && (
                <form onSubmit={handleSaveProduct} className="space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                    <h3 className="font-display text-base font-bold text-[#0B1B33]">
                      {editingDraft.id ? 'Edit Produk / Layanan' : 'Tambah Produk / Layanan Baru'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingDraft(null)}
                      className="text-sm font-medium text-[#52607A] hover:text-[#0B1B33] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Nama Produk / Jasa *</span>
                      <input
                        type="text"
                        value={editingDraft.name}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, name: e.target.value } : d))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Kategori *</span>
                      <input
                        list="admin-category-list"
                        value={editingDraft.category}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, category: e.target.value } : d))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                      <datalist id="admin-category-list">
                        {store.categories.map((cat) => (
                          <option key={cat} value={cat} />
                        ))}
                      </datalist>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Harga (Rp) *</span>
                      <input
                        type="number"
                        min="0"
                        value={editingDraft.price}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, price: e.target.value } : d))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm tabular-nums text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Satuan</span>
                      <input
                        type="text"
                        value={editingDraft.unit}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, unit: e.target.value } : d))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Estimasi</span>
                      <input
                        type="text"
                        value={editingDraft.turnaround}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, turnaround: e.target.value } : d))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Garansi</span>
                      <input
                        type="text"
                        value={editingDraft.revisions}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, revisions: e.target.value } : d))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#0B1B33]">Foto Katalog</span>
                      <div className="flex items-center gap-2">
                        <input
                          ref={imageInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) =>
                            readValidatedImage(e.target.files?.[0], (url) =>
                              setEditingDraft((d) => (d ? { ...d, imageUrl: url } : d))
                            )
                          }
                        />
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                          <span>Unggah Foto (Tanpa Batas MB)</span>
                        </button>
                        {editingDraft.imageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingDraft((d) => (d ? { ...d, imageUrl: '' } : d))
                            }
                            className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer"
                          >
                            Hapus Foto
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <input
                          type="url"
                          value={
                            editingDraft.imageUrl.startsWith('data:') ? '' : editingDraft.imageUrl
                          }
                          onChange={(e) =>
                            setEditingDraft((d) => (d ? { ...d, imageUrl: e.target.value } : d))
                          }
                          onPaste={(e) => {
                            const items = e.clipboardData?.items;
                            if (!items) return;
                            for (const item of Array.from(items)) {
                              if (item.type.startsWith('image/')) {
                                const file = item.getAsFile();
                                if (file) {
                                  e.preventDefault();
                                  void readValidatedImage(file, (url) =>
                                    setEditingDraft((d) => (d ? { ...d, imageUrl: url } : d))
                                  );
                                  showNotice('ok', 'Gambar berhasil ditempel langsung dari clipboard.');
                                  return;
                                }
                              }
                            }
                          }}
                          placeholder="Tempel URL foto / Google Drive / Ctrl+V gambar"
                          className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-[#52607A]">
                          Link foto langsung (HTTPS / Google Drive / Dropbox / GitHub / Imgur) terbuka tanpa memakan penyimpanan lokal. Bisa juga tekan <strong>Ctrl+V</strong> setelah menyalin gambar dari ChatGPT tanpa download.
                        </p>
                      </div>
                      <select
                        value={editingDraft.artwork}
                        onChange={(e) =>
                          setEditingDraft((d) =>
                            d ? { ...d, artwork: e.target.value as ArtworkVariant } : d
                          )
                        }
                        className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      >
                        {ARTWORK_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            Ilustrasi Cadangan: {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {(() => {
                      const diagnosis = diagnoseImageUrl(editingDraft.imageUrl);
                      if (!diagnosis) return null;
                      return (
                        <p className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-2 text-xs leading-relaxed text-[#92400E]">
                          {diagnosis.message}
                        </p>
                      );
                    })()}
                    {editingDraft.imageUrl && (
                      <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-white p-2">
                        <img
                          src={resolveImageUrl(editingDraft.imageUrl)}
                          alt="Pratinjau foto katalog"
                          referrerPolicy="no-referrer"
                          className="h-14 w-20 rounded object-cover"
                        />
                        <p className="text-xs text-[#4E5E77]">Pratinjau foto kustom produk.</p>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Label Sorotan</span>
                      <input
                        type="text"
                        value={editingDraft.highlight}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, highlight: e.target.value } : d))
                        }
                        placeholder="Terlaris / Baru / Promo"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Diskon Produk (%)</span>
                      <input
                        type="number"
                        min="0"
                        max="90"
                        step="0.5"
                        value={editingDraft.discountPercent}
                        onChange={(e) =>
                          setEditingDraft((d) =>
                            d ? { ...d, discountPercent: e.target.value } : d
                          )
                        }
                        placeholder="Kosong = ikut promo toko"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm tabular-nums text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-2.5 pt-6 text-sm font-medium text-[#0B1B33] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingDraft.inStock}
                        onChange={(e) =>
                          setEditingDraft((d) => (d ? { ...d, inStock: e.target.checked } : d))
                        }
                        className="h-4 w-4 rounded border-[#CBD5E1]"
                      />
                      <span>Produk Tersedia</span>
                    </label>
                  </div>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Deskripsi Singkat</span>
                    <textarea
                      rows={2}
                      value={editingDraft.shortDescription}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, shortDescription: e.target.value } : d
                        )
                      }
                      className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Deskripsi Lengkap</span>
                    <textarea
                      rows={3}
                      value={editingDraft.fullDescription}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, fullDescription: e.target.value } : d
                        )
                      }
                      className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">
                      Poin Keunggulan (1 baris per poin)
                    </span>
                    <textarea
                      rows={3}
                      value={editingDraft.deliverablesText}
                      onChange={(e) =>
                        setEditingDraft((d) =>
                          d ? { ...d, deliverablesText: e.target.value } : d
                        )
                      }
                      className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>

                  <div className="flex items-center gap-3 border-t border-[#E2E8F0] pt-4">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071A36] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-4 w-4 text-[#F2C450]" />
                      <span>{busy ? 'Menyimpan...' : 'Simpan Produk'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingDraft(null)}
                      className="min-h-10 rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-medium text-[#0B1B33] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </form>
              )}

              {/* TAB: CATEGORIES */}
              {activeTab === 'categories' && (
                <div className="max-w-xl space-y-5">
                  <form onSubmit={handleAddCategory} className="flex gap-2">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Tambah kategori baru..."
                      className="min-h-10 flex-1 rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy || !newCategoryName.trim()}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#071A36] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tambah</span>
                    </button>
                  </form>
                  <ul className="divide-y divide-[#E2E8F0] rounded-xl border border-[#E2E8F0]">
                    {store.categories.map((cat) => (
                      <li
                        key={cat}
                        className="flex items-center justify-between gap-4 px-4 py-3 text-sm"
                      >
                        <div>
                          <p className="font-medium text-[#0B1B33]">{cat}</p>
                          <p className="text-xs text-[#52607A] tabular-nums">
                            {store.products.filter((p) => p.category === cat).length} produk
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy || store.categories.length <= 1}
                          onClick={() => void handleRemoveCategory(cat)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#991B1B] hover:underline disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* TAB: EVENTS (NO MB LIMIT IMAGE/VIDEO) */}
              {activeTab === 'events' && (
                <div className="space-y-6">
                  <form
                    onSubmit={(e) => void handleCreateEvent(e)}
                    className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0B1B33]">
                          <Megaphone className="h-4 w-4 text-[#B38118]" aria-hidden="true" />
                          <span>Update Event / Pengumuman Atas</span>
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#4E5E77]">
                          Unggah poster gambar atau video promosi <strong>tanpa batas MB</strong>.
                          Event aktif akan otomatis tampil di bagian paling atas halaman utama.
                        </p>
                      </div>
                    </div>

                    {isStaticModeEnv() && (
                      <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                        Saat berjalan di mode statis (GitHub Pages), unggah file besar langsung
                        membutuhkan server Node. Anda tetap bisa menempelkan tautan URL gambar
                        atau video <strong>https://</strong> di kolom di bawah.
                      </div>
                    )}

                    {/* Direct file upload drop area */}
                    <div className="space-y-3 rounded-xl border border-dashed border-[#CBD5E1] bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-[#4E5E77]">
                          <p className="font-semibold text-[#0B1B33]">
                            Unggah File Gambar / Video Langsung (Tanpa Batas MB)
                          </p>
                          <p className="mt-0.5">
                            Mendukung JPG, PNG, WebP, GIF, MP4, WebM, MOV, M4V, dan OGG.
                          </p>
                        </div>
                        <input
                          ref={eventFileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,video/x-m4v,video/ogg"
                          className="hidden"
                          onChange={(e) => void handleEventFileSelect(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          disabled={eventUploading || busy}
                          onClick={() => eventFileInputRef.current?.click()}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#071A36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="h-3.5 w-3.5 text-[#F2C450]" aria-hidden="true" />
                          <span>
                            {eventUploading ? 'Mengunggah...' : 'Pilih Gambar / Video'}
                          </span>
                        </button>
                      </div>

                      {eventUploading && eventUploadProgress && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-xs font-medium text-[#0B1B33] tabular-nums">
                            <span>Mengunggah media ke server...</span>
                            <span>
                              {eventUploadProgress.percent}% (
                              {formatFileSize(eventUploadProgress.loaded)} /{' '}
                              {formatFileSize(eventUploadProgress.total)})
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                            <div
                              className="h-full bg-[#071A36] transition-all duration-150"
                              style={{ width: `${eventUploadProgress.percent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Or paste external URL */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <label className="block text-sm sm:col-span-3">
                        <span className="font-medium text-[#0B1B33]">
                          Atau Tautan URL Gambar / Video
                        </span>
                        <input
                          type="text"
                          value={eventMediaUrl}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEventMediaUrl(val);
                            if (/\.(mp4|webm|mov|m4v|ogg|ogv)(\?.*)?$/i.test(val.trim())) {
                              setEventMediaType('video');
                            }
                          }}
                          placeholder="https://... atau terisi otomatis setelah unggah file"
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">Tipe Media</span>
                        <select
                          value={eventMediaType}
                          onChange={(e) =>
                            setEventMediaType(e.target.value === 'video' ? 'video' : 'image')
                          }
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        >
                          <option value="image">Gambar</option>
                          <option value="video">Video</option>
                        </select>
                      </label>
                    </div>

                    {/* Live Preview */}
                    {eventMediaUrl.trim() && (
                      <div className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#051428]">
                        <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs text-[#CBD6E6]">
                          <span className="inline-flex items-center gap-1.5">
                            {eventMediaType === 'video' ? (
                              <Film className="h-3.5 w-3.5 text-[#F2C450]" aria-hidden="true" />
                            ) : (
                              <ImagePlus className="h-3.5 w-3.5 text-[#F2C450]" aria-hidden="true" />
                            )}
                            <span>
                              Pratinjau {eventMediaType === 'video' ? 'Video' : 'Gambar'} Event
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setEventMediaUrl('')}
                            className="text-xs font-medium text-[#FCA5A5] hover:underline cursor-pointer"
                          >
                            Ganti Media
                          </button>
                        </div>
                        {eventMediaType === 'video' ? (
                          <video
                            src={resolveImageUrl(eventMediaUrl.trim())}
                            controls
                            playsInline
                            preload="metadata"
                            className="block max-h-64 w-full bg-black object-contain"
                          />
                        ) : (
                          <img
                            src={resolveImageUrl(eventMediaUrl.trim())}
                            alt="Pratinjau media event"
                            referrerPolicy="no-referrer"
                            className="block max-h-64 w-full object-contain bg-[#040E1D]"
                          />
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">
                          Judul Event (Opsional)
                        </span>
                        <input
                          type="text"
                          value={eventTitle}
                          onChange={(e) => setEventTitle(e.target.value)}
                          placeholder="Contoh: Promo Akhir Tahun / Webinar Gratis"
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">
                          Teks Tombol Aksi (Opsional)
                        </span>
                        <input
                          type="text"
                          value={eventCtaLabel}
                          onChange={(e) => setEventCtaLabel(e.target.value)}
                          placeholder="Contoh: Daftar Sekarang / Lihat Promo"
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">
                          Deskripsi Singkat (Opsional)
                        </span>
                        <textarea
                          rows={2}
                          value={eventCaption}
                          onChange={(e) => setEventCaption(e.target.value)}
                          placeholder="Tambahkan keterangan atau jadwal event..."
                          className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">
                          Link Tombol Aksi (Opsional)
                        </span>
                        <input
                          type="text"
                          value={eventCtaUrl}
                          onChange={(e) => setEventCtaUrl(e.target.value)}
                          placeholder="https://... atau #katalog"
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
                      <label className="inline-flex items-center gap-2 text-sm text-[#0B1B33] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={eventActive}
                          onChange={(e) => setEventActive(e.target.checked)}
                          className="h-4 w-4 rounded border-[#CBD5E1]"
                        />
                        <span>Tampilkan langsung di atas website</span>
                      </label>

                      <button
                        type="submit"
                        disabled={busy || eventUploading || !eventMediaUrl.trim()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071A36] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                      >
                        <Check className="h-4 w-4 text-[#F2C450]" aria-hidden="true" />
                        <span>{busy ? 'Menyimpan...' : 'Publikasikan Event'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Existing Events List */}
                  <div className="space-y-3">
                    <h3 className="font-display text-sm font-bold text-[#0B1B33]">
                      Daftar Event ({adminEvents.length})
                    </h3>
                    {eventsLoading ? (
                      <p className="py-8 text-center text-sm text-[#52607A]">Memuat event...</p>
                    ) : adminEvents.length === 0 ? (
                      <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-10 text-center">
                        <p className="font-display text-sm font-semibold text-[#0B1B33]">
                          Belum ada event yang ditambahkan
                        </p>
                        <p className="mt-1 text-xs text-[#52607A]">
                          Unggah gambar atau video di atas agar muncul paling atas di halaman utama.
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-3">
                        {adminEvents.map((ev) => (
                          <li
                            key={ev.id}
                            className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:flex-row sm:items-center"
                          >
                            <div className="h-20 w-32 shrink-0 overflow-hidden rounded-lg border border-[#E2E8F0] bg-[#051428]">
                              {ev.mediaType === 'video' ? (
                                <video
                                  src={resolveImageUrl(ev.mediaUrl)}
                                  preload="metadata"
                                  muted
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <img
                                  src={resolveImageUrl(ev.mediaUrl)}
                                  alt={ev.title || 'Event'}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={
                                    ev.active !== false
                                      ? 'font-semibold text-[#15803D]'
                                      : 'font-semibold text-[#64748B]'
                                  }
                                >
                                  {ev.active !== false ? 'Aktif di Atas' : 'Tersembunyi'}
                                </span>
                                <span className="text-[#CBD5E1]">·</span>
                                <span className="text-[#52607A]">
                                  {ev.mediaType === 'video' ? 'Video' : 'Gambar'}
                                </span>
                                {ev.createdAt && (
                                  <>
                                    <span className="text-[#CBD5E1]">·</span>
                                    <span className="text-[#52607A]">{ev.createdAt}</span>
                                  </>
                                )}
                              </div>
                              <p className="truncate font-display text-sm font-bold text-[#0B1B33]">
                                {ev.title || '(Tanpa judul)'}
                              </p>
                              {ev.caption && (
                                <p className="line-clamp-2 text-xs text-[#4E5E77]">{ev.caption}</p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleEventActive(ev)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer whitespace-nowrap"
                              >
                                {ev.active !== false ? (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Sembunyikan</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Tampilkan</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteEvent(ev)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[#FECACA] px-2.5 py-1 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: FAQ & LEGAL */}
              {activeTab === 'content' && (
                <form onSubmit={handleSaveContent} className="space-y-6">
                  <div className="space-y-3">
                    <h3 className="font-display text-sm font-bold text-[#0B1B33]">
                      Pertanyaan Umum (FAQ)
                    </h3>
                    <div className="space-y-2.5">
                      {faqsDraft.map((faq) => (
                        <div
                          key={faq.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                        >
                          <div className="min-w-0 flex-1 text-sm">
                            <p className="font-semibold text-[#0B1B33]">{faq.question}</p>
                            <p className="mt-1 text-xs text-[#4E5E77]">{faq.answer}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setFaqsDraft((prev) => prev.filter((item) => item.id !== faq.id))
                            }
                            aria-label="Hapus FAQ"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 gap-2 rounded-lg border border-dashed border-[#CBD5E1] p-3">
                      <input
                        type="text"
                        value={newFaqQ}
                        onChange={(e) => setNewFaqQ(e.target.value)}
                        placeholder="Pertanyaan baru..."
                        className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                      />
                      <textarea
                        rows={2}
                        value={newFaqA}
                        onChange={(e) => setNewFaqA(e.target.value)}
                        placeholder="Jawaban..."
                        className="resize-none rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleAddFaqItem}
                        className="inline-flex w-fit items-center gap-1 rounded-md border border-[#0B1B33] px-3 py-1.5 text-xs font-semibold text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tambah Baris FAQ</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4 border-t border-[#E2E8F0] pt-5">
                    <h3 className="font-display text-sm font-bold text-[#0B1B33]">
                      Dokumen Legal Resmi
                    </h3>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Syarat & Ketentuan</span>
                      <textarea
                        rows={4}
                        value={legalDraft.terms}
                        onChange={(e) =>
                          setLegalDraft((l) => ({ ...l, terms: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Kebijakan Privasi</span>
                      <textarea
                        rows={4}
                        value={legalDraft.privacy}
                        onChange={(e) =>
                          setLegalDraft((l) => ({ ...l, privacy: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">
                        Kebijakan Revisi & Refund
                      </span>
                      <textarea
                        rows={4}
                        value={legalDraft.refund}
                        onChange={(e) =>
                          setLegalDraft((l) => ({ ...l, refund: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071A36] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                  >
                    <Check className="h-4 w-4 text-[#F2C450]" />
                    <span>{busy ? 'Menyimpan...' : 'Simpan FAQ & Kebijakan'}</span>
                  </button>
                </form>
              )}

              {/* TAB: REVIEWS MODERATION */}
              {activeTab === 'reviews' && (
                <div className="space-y-4">
                  <p className="text-sm text-[#4E5E77]">
                    Kelola, setujui, sembunyikan, atau hapus ulasan pelanggan. Aktifkan mode
                    persetujuan wajib di tab <strong>Kontak & WA</strong> untuk anti-spam.
                  </p>
                  {reviewsLoading ? (
                    <p className="py-10 text-center text-sm text-[#52607A]">Memuat ulasan...</p>
                  ) : adminReviews.length === 0 ? (
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-12 text-center">
                      <p className="font-display text-sm font-semibold text-[#0B1B33]">
                        Belum ada ulasan masuk
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-3">
                      {adminReviews.map((rev) => {
                        const isApproved = rev.approved !== false;
                        return (
                          <li
                            key={`${rev.productId}-${rev.id}`}
                            className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:items-start sm:justify-between"
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#52607A]">
                                <span className="font-semibold text-[#0B1B33]">
                                  {rev.productName}
                                </span>
                                <span>·</span>
                                <span>{rev.authorName}</span>
                                <span>·</span>
                                <StarRatingDisplay rating={rev.rating} size="sm" />
                                <span>·</span>
                                <span
                                  className={
                                    isApproved
                                      ? 'font-semibold text-[#15803D]'
                                      : 'font-semibold text-[#B38118]'
                                  }
                                >
                                  {isApproved ? 'Tayang' : 'Menunggu Persetujuan'}
                                </span>
                              </div>
                              <p className="text-sm text-[#334155]">{rev.comment}</p>
                              {rev.imageUrl && (
                                <img
                                  src={resolveImageUrl(rev.imageUrl)}
                                  alt={`Foto ulasan ${rev.authorName}`}
                                  referrerPolicy="no-referrer"
                                  className="mt-2 h-20 w-28 rounded-lg border border-[#E2E8F0] object-cover"
                                />
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleToggleReviewApproval(
                                    rev.productId,
                                    rev.id,
                                    !isApproved
                                  )
                                }
                                className="inline-flex min-h-8 items-center rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs font-medium text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                              >
                                {isApproved ? 'Sembunyikan' : 'Setujui'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteReview(rev.productId, rev.id)}
                                className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[#FECACA] px-2.5 py-1 text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {/* TAB: ORDERS */}
              {activeTab === 'orders' && (() => {
                const normalizeOrdStatus = (st: OrderStatus) =>
                  st === 'Baru' ? 'Dalam Antrian' : st;
                const queuedOrders = orders.filter(
                  (o) => normalizeOrdStatus(o.status) === 'Dalam Antrian'
                );
                const statusCounts: Record<
                  'Semua' | 'Dalam Antrian' | 'Di-ACC' | 'Diproses' | 'Selesai' | 'Dibatalkan',
                  number
                > = {
                  Semua: orders.length,
                  'Dalam Antrian': queuedOrders.length,
                  'Di-ACC': orders.filter((o) => normalizeOrdStatus(o.status) === 'Di-ACC').length,
                  Diproses: orders.filter((o) => normalizeOrdStatus(o.status) === 'Diproses').length,
                  Selesai: orders.filter((o) => normalizeOrdStatus(o.status) === 'Selesai').length,
                  Dibatalkan: orders.filter((o) => normalizeOrdStatus(o.status) === 'Dibatalkan').length,
                };
                const filteredOrders =
                  orderStatusFilter === 'Semua'
                    ? orders
                    : orders.filter((o) => normalizeOrdStatus(o.status) === orderStatusFilter);

                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-[#4E5E77]">
                        Setiap pesanan masuk otomatis secara real-time. Klik{' '}
                        <strong>ACC Pesanan</strong> atau <strong>ACC Semua Antrian</strong> agar
                        status pembeli langsung berubah di menu <strong>Pesanan Saya</strong>.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {queuedOrders.length > 0 && (
                          <button
                            type="button"
                            disabled={bulkConfirming || ordersLoading}
                            onClick={() => void handleConfirmAllQueued()}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {bulkConfirming
                                ? 'Mengonfirmasi...'
                                : `ACC Semua Antrian (${queuedOrders.length})`}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={ordersLoading}
                          onClick={() => void handleRefreshOrders()}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1 text-xs font-medium text-[#0B1B33] hover:bg-[#F8FAFC] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${ordersLoading ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>Muat Ulang</span>
                        </button>
                      </div>
                    </div>

                    {orders.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            'Semua',
                            'Dalam Antrian',
                            'Di-ACC',
                            'Diproses',
                            'Selesai',
                            'Dibatalkan',
                          ] as const
                        ).map((st) => {
                          const isActive = orderStatusFilter === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setOrderStatusFilter(st)}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                isActive
                                  ? 'border-[#071A36] bg-[#071A36] text-white'
                                  : 'border-[#E2E8F0] bg-white text-[#4E5E77] hover:border-[#CBD5E1] hover:text-[#0B1B33]'
                              }`}
                            >
                              <span>{st}</span>
                              <span
                                className={`tabular-nums text-[10px] font-bold ${
                                  isActive ? 'text-[#F2C450]' : 'text-[#64748B]'
                                }`}
                              >
                                {statusCounts[st]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {orderFeedback && (
                      <div
                        className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                          orderFeedback.type === 'ok'
                            ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                            : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                        }`}
                      >
                        {orderFeedback.text}
                      </div>
                    )}

                    {ordersLoading ? (
                      <p className="py-10 text-center text-sm text-[#52607A]">
                        Memuat daftar pesanan...
                      </p>
                    ) : filteredOrders.length === 0 ? (
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-12 text-center">
                        <p className="font-display text-sm font-semibold text-[#0B1B33]">
                          {orders.length === 0
                            ? 'Belum ada pesanan masuk'
                            : 'Tidak ada pesanan pada filter ini'}
                        </p>
                      </div>
                    ) : (
                      <ul className="space-y-3">
                        {filteredOrders.map((order) => {
                          const isQueued =
                            order.status === 'Dalam Antrian' || order.status === 'Baru';
                          const isAcc = order.status === 'Di-ACC';
                          const isProcessing = order.status === 'Diproses';
                          const isUpdating = updatingOrderCode === order.code;
                          const customerWaUrl = order.customerPhone
                            ? buildWhatsAppUrl(
                                order.customerPhone,
                                `Halo ${order.customerName}, ini dari ${store.settings.storeName}. Pesanan *${order.code}* Anda berstatus: *${normalizeOrdStatus(order.status)}*.`
                              )
                            : '';
                          return (
                            <li
                              key={order.code}
                              className={`rounded-xl border p-4 ${
                                isQueued
                                  ? 'border-[#F59E0B]/60 bg-[#FFFBEB]/60'
                                  : 'border-[#E2E8F0] bg-white'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <p className="font-display text-sm font-bold text-[#0B1B33] tabular-nums">
                                    {order.code} · {order.customerName}
                                  </p>
                                  <p className="mt-0.5 text-xs text-[#52607A]">
                                    {order.createdAt} · {order.paymentMethod}
                                    {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                                    {order.buyerEmail ? ` · ${order.buyerEmail}` : ''}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-display text-sm font-bold tabular-nums text-[#0B1B33]">
                                    {formatRupiah(order.total)}
                                  </span>
                                  {customerWaUrl && (
                                    <a
                                      href={customerWaUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[#16A34A]/40 bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#15803D] hover:bg-[#DCFCE7] whitespace-nowrap"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Chat WA</span>
                                    </a>
                                  )}
                                  {isQueued && (
                                    <button
                                      type="button"
                                      disabled={isUpdating || bulkConfirming}
                                      onClick={() =>
                                        void handleOrderStatusChange(order.code, 'Di-ACC')
                                      }
                                      className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[#16A34A] px-3 py-1 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>{isUpdating ? 'Menyimpan...' : 'ACC Pesanan'}</span>
                                    </button>
                                  )}
                                  {isAcc && (
                                    <button
                                      type="button"
                                      disabled={isUpdating || bulkConfirming}
                                      onClick={() =>
                                        void handleOrderStatusChange(order.code, 'Diproses')
                                      }
                                      className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[#1D4ED8] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                                    >
                                      <span>{isUpdating ? 'Menyimpan...' : 'Mulai Proses'}</span>
                                    </button>
                                  )}
                                  {isProcessing && (
                                    <button
                                      type="button"
                                      disabled={isUpdating || bulkConfirming}
                                      onClick={() =>
                                        void handleOrderStatusChange(order.code, 'Selesai')
                                      }
                                      className="inline-flex min-h-8 items-center gap-1 rounded-md bg-[#15803D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-60 cursor-pointer whitespace-nowrap"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>{isUpdating ? 'Menyimpan...' : 'Tandai Selesai'}</span>
                                    </button>
                                  )}
                                  <select
                                    disabled={isUpdating || bulkConfirming}
                                    value={order.status}
                                    onChange={(e) =>
                                      void handleOrderStatusChange(
                                        order.code,
                                        e.target.value as OrderStatus
                                      )
                                    }
                                    className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0B1B33] disabled:opacity-60"
                                  >
                                    {ORDER_STATUSES.map((st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                              <ul className="mt-3 space-y-1 border-t border-[#EDF1F7] pt-2.5 text-xs text-[#4E5E77]">
                                {order.items.map((it, idx) => (
                                  <li key={`${order.code}-${idx}`} className="flex justify-between gap-4">
                                    <span>
                                      {it.quantity}x {it.name}
                                    </span>
                                    <span className="tabular-nums">{formatRupiah(it.subtotal)}</span>
                                  </li>
                                ))}
                                {(order.discountAmount ?? 0) > 0 && (
                                  <li className="flex justify-between gap-4 pt-1 font-medium text-[#B91C1C]">
                                    <span>Diskon ({order.discountLabel || 'Promo'})</span>
                                    <span className="tabular-nums">
                                      -{formatRupiah(order.discountAmount ?? 0)}
                                    </span>
                                  </li>
                                )}
                              </ul>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })()}

              {/* TAB: CUSTOM DISCOUNT */}
              {activeTab === 'discounts' && (
                <form onSubmit={handleSaveDiscount} className="max-w-2xl space-y-5">
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 space-y-4">
                    <div className="flex items-start gap-3">
                      <Tag className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" aria-hidden="true" />
                      <div>
                        <h3 className="font-display text-base font-bold text-[#0B1B33]">
                          Diskon Custom Toko
                        </h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#4E5E77]">
                          Atur promo diskon persentase (%) atau potongan nominal (Rp) yang otomatis
                          dihitung server pada katalog, keranjang, dan pesan WhatsApp. Untuk diskon
                          khusus satu produk saja, atur kolom <strong>Diskon Produk (%)</strong> di
                          menu <strong>Produk</strong>.
                        </p>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B1B33] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={discountDraft.enabled}
                        onChange={(e) =>
                          setDiscountDraft((d) => ({ ...d, enabled: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-[#CBD5E1]"
                      />
                      <span>Aktifkan Diskon Promo di Toko</span>
                    </label>

                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Nama Promo / Label Diskon</span>
                      <input
                        type="text"
                        value={discountDraft.label}
                        onChange={(e) =>
                          setDiscountDraft((d) => ({ ...d, label: e.target.value }))
                        }
                        placeholder="Contoh: Diskon Tahun Baru 2027"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">Jenis Diskon</span>
                        <select
                          value={discountDraft.type}
                          onChange={(e) =>
                            setDiscountDraft((d) => ({
                              ...d,
                              type: e.target.value === 'fixed' ? 'fixed' : 'percent',
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        >
                          <option value="percent">Persen (%)</option>
                          <option value="fixed">Potongan Nominal (Rp)</option>
                        </select>
                      </label>

                      <label className="block text-sm">
                        <span className="font-medium text-[#0B1B33]">
                          {discountDraft.type === 'percent'
                            ? 'Nilai Persen (1 – 90%)'
                            : 'Nilai Potongan (Rp)'}
                        </span>
                        <input
                          type="number"
                          min="0"
                          max={discountDraft.type === 'percent' ? 90 : 100000000}
                          step={discountDraft.type === 'percent' ? '0.5' : '500'}
                          value={discountDraft.value}
                          onChange={(e) =>
                            setDiscountDraft((d) => ({
                              ...d,
                              value: Number(e.target.value) || 0,
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm tabular-nums text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                        />
                      </label>
                    </div>

                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">
                        Catatan / Periode Promo (Opsional)
                      </span>
                      <input
                        type="text"
                        value={discountDraft.note ?? ''}
                        onChange={(e) =>
                          setDiscountDraft((d) => ({ ...d, note: e.target.value }))
                        }
                        placeholder="Contoh: Periode Promo: 1 – 31 Januari 2027"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] focus:border-[#0B1B33] focus:outline-none"
                      />
                    </label>

                    {/* Live example preview */}
                    {(() => {
                      const preview = sanitizeStoreDiscount(discountDraft);
                      const samplePrice = 35000;
                      const discountCut = !preview.enabled
                        ? 0
                        : preview.type === 'percent'
                          ? Math.round(samplePrice * (preview.value / 100))
                          : Math.min(samplePrice, Math.round(preview.value));
                      const finalSample = Math.max(0, samplePrice - discountCut);
                      return (
                        <div className="rounded-lg border border-[#DCE3EE] bg-white px-4 py-3 text-xs text-[#334155]">
                          <p className="font-semibold text-[#0B1B33]">
                            Simulasi pada layanan {formatRupiah(samplePrice)}:
                          </p>
                          <p className="mt-1 tabular-nums">
                            {preview.enabled && discountCut > 0 ? (
                              <>
                                Harga normal{' '}
                                <span className="line-through text-[#64748B]">
                                  {formatRupiah(samplePrice)}
                                </span>{' '}
                                → Hemat{' '}
                                <strong className="text-[#B91C1C]">
                                  -{formatRupiah(discountCut)}
                                </strong>{' '}
                                → Harga akhir{' '}
                                <strong className="text-[#15803D]">
                                  {formatRupiah(finalSample)}
                                </strong>
                              </>
                            ) : (
                              <span>Diskon nonaktif — harga tampil normal ({formatRupiah(samplePrice)}).</span>
                            )}
                          </p>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071A36] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-4 w-4 text-[#F2C450]" />
                      <span>{busy ? 'Menyimpan...' : 'Simpan Diskon'}</span>
                    </button>
                    {store.settings.discount?.enabled && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!token) return;
                          setBusy(true);
                          try {
                            const disabled = sanitizeStoreDiscount({
                              ...discountDraft,
                              enabled: false,
                            });
                            const next = await updateStoreSettings(token, {
                              ...store.settings,
                              whatsappNumber: sanitizePhone(store.settings.whatsappNumber),
                              discount: disabled,
                            });
                            onStoreChange(next);
                            setDiscountDraft(disabled);
                            showNotice('ok', 'Promo diskon toko berhasil dinonaktifkan.');
                          } catch (err: unknown) {
                            showNotice(
                              'err',
                              extractFriendlyError(err, 'Gagal menonaktifkan diskon.')
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="inline-flex min-h-10 items-center rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-medium text-[#52607A] hover:text-[#0B1B33] cursor-pointer"
                      >
                        Matikan Promo
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* TAB: SETTINGS & OFFICIAL CONTACT */}
              {activeTab === 'settings' && (
                <form onSubmit={handleSaveSettings} className="max-w-2xl space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Nama Toko</span>
                      <input
                        type="text"
                        value={settingsDraft.storeName}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, storeName: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Nomor WhatsApp Resmi</span>
                      <input
                        type="text"
                        value={settingsDraft.whatsappNumber}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, whatsappNumber: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm tabular-nums text-[#0B1B33]"
                      />
                      <span className="mt-1 block text-xs text-[#52607A]">
                        Aktif: {formatDisplayPhone(cleanWa)}
                      </span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Email Resmi</span>
                      <input
                        type="email"
                        value={settingsDraft.email}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, email: e.target.value }))
                        }
                        placeholder="halo@domainanda.id"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Alamat / Domisili Usaha</span>
                      <input
                        type="text"
                        value={settingsDraft.address}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, address: e.target.value }))
                        }
                        placeholder="Kota, Indonesia"
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">URL Instagram</span>
                      <input
                        type="url"
                        value={settingsDraft.instagram}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, instagram: e.target.value }))
                        }
                        placeholder="https://instagram.com/..."
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">URL TikTok</span>
                      <input
                        type="url"
                        value={settingsDraft.tiktok}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, tiktok: e.target.value }))
                        }
                        placeholder="https://tiktok.com/@..."
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                  </div>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Judul Utama (Hero)</span>
                    <input
                      type="text"
                      value={settingsDraft.heroHeadline}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, heroHeadline: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Subjudul Utama (Hero)</span>
                    <textarea
                      rows={2}
                      value={settingsDraft.heroSubheadline}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, heroSubheadline: e.target.value }))
                      }
                      className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">
                      Kalimat Pembuka Pesan Otomatis WhatsApp
                    </span>
                    <textarea
                      rows={2}
                      value={settingsDraft.greetingText}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, greetingText: e.target.value }))
                      }
                      className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Jam Operasional</span>
                      <input
                        type="text"
                        value={settingsDraft.operatingHours}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, operatingHours: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#0B1B33]">Cakupan Layanan</span>
                      <input
                        type="text"
                        value={settingsDraft.locationNote}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({ ...s, locationNote: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33]"
                      />
                    </label>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsDraft.requireReviewApproval}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({
                          ...s,
                          requireReviewApproval: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1]"
                    />
                    <span>
                      <strong className="font-semibold text-[#0B1B33]">
                        Moderasi Ulasan (Anti-Spam)
                      </strong>
                      <span className="block text-xs text-[#52607A]">
                        Ulasan baru akan menunggu persetujuan admin di tab Ulasan sebelum tampil
                        publik.
                      </span>
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-4">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071A36] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-4 w-4 text-[#F2C450]" />
                      <span>{busy ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
                    </button>
                    <a
                      href={testWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-medium text-[#0B1B33] hover:bg-[#F8FAFC]"
                    >
                      <span>Uji Link WhatsApp</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </form>
              )}

              {/* TAB: BACKUP & GITHUB */}
              {activeTab === 'backup' && (
                <div className="max-w-2xl space-y-6">
                  <div className="space-y-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5">
                    <h3 className="font-display text-base font-bold text-[#0B1B33]">
                      Cadangkan & Pulihkan Seluruh Data Website
                    </h3>
                    <p className="text-sm leading-relaxed text-[#4E5E77]">
                      Ekspor katalog, event, FAQ, kebijakan resmi, dan ulasan ke file JSON.
                      Password admin serta kontak pelanggan tetap aman terpisah.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => void handleExport()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#071A36] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0C2850] cursor-pointer"
                      >
                        <Download className="h-4 w-4 text-[#F2C450]" />
                        <span>Unduh Backup JSON</span>
                      </button>
                      <input
                        ref={importInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(e) => void handleImportFile(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        <Upload className="h-4 w-4" />
                        <span>Impor Backup JSON</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResetCatalog()}
                        className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[#991B1B] hover:underline cursor-pointer"
                      >
                        <RotateCcw className="h-4 w-4" />
                        <span>Reset Default</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

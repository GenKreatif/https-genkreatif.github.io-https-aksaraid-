import { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Link2,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { Product, SavedOrder, StorefrontPayload, StoreSettings } from '../types';
import { extractFriendlyError } from '../firebase';
import { submitProductReview, submitServerOrder } from '../utils/api';
import { processUploadedImage } from '../utils/imageUpload';
import { resolveImageUrl } from '../utils/imageUrl';
import {
  buildSingleProductMessage,
  buildWhatsAppUrl,
  formatDisplayPhone,
  formatRupiah,
  generateOrderCode,
  triggerWhatsAppLink,
} from '../utils/whatsapp';
import { ProductArtwork } from './ProductArtwork';
import {
  computeRatingStats,
  StarRatingDisplay,
  StarRatingInput,
} from './StarRating';

interface QuickOrderModalProps {
  product: Product;
  settings: StoreSettings;
  initialTab?: 'order' | 'reviews';
  currentUser: { uid: string; email: string | null; displayName: string | null } | null;
  onSignInCustomer: () => Promise<unknown>;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, note: string) => void;
  onOrderClick?: (productId: string) => void;
  onOrderSubmitted?: (order: SavedOrder) => void;
  onTrackOrder?: (orderCode: string) => void;
  onOpenMyOrders?: () => void;
  onStoreChange: (nextStore: StorefrontPayload) => void;
}

export function QuickOrderModal({
  product,
  settings,
  initialTab = 'order',
  currentUser,
  onSignInCustomer,
  onClose,
  onAddToCart,
  onOrderClick,
  onOrderSubmitted,
  onTrackOrder,
  onOpenMyOrders,
  onStoreChange,
}: QuickOrderModalProps) {
  const [activeTab, setActiveTab] = useState<'order' | 'reviews'>(initialTab);
  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState(currentUser?.displayName || '');
  const [deadline, setDeadline] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<SavedOrder | null>(null);

  // Review form state
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewImage, setReviewImage] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const orderCode = useMemo(() => generateOrderCode(), [product.id]);
  const reviews = product.reviews ?? [];
  const { average, count } = computeRatingStats(reviews);

  const message = useMemo(
    () =>
      buildSingleProductMessage({
        settings,
        product,
        quantity,
        customerName,
        deadline,
        note,
        orderCode,
      }),
    [settings, product, quantity, customerName, deadline, note, orderCode]
  );

  const waUrl = buildWhatsAppUrl(settings.whatsappNumber, message);
  const total = product.price * quantity;

  const handleInstantOrder = async () => {
    setOrderError('');
    let activeUser = currentUser;
    if (!activeUser) {
      setSigningIn(true);
      try {
        const user = (await onSignInCustomer()) as
          | { uid?: string; email?: string | null; displayName?: string | null }
          | undefined;
        if (user?.displayName && !customerName.trim()) {
          setCustomerName(user.displayName);
        }
        activeUser = {
          uid: user?.uid || 'google-user',
          email: user?.email ?? null,
          displayName: user?.displayName ?? null,
        };
      } catch (err: unknown) {
        setOrderError(
          extractFriendlyError(
            err,
            'Gagal login dengan Google. Anda tetap bisa klik "Kirim ke WA tanpa login" di bawah.'
          )
        );
        return;
      } finally {
        setSigningIn(false);
      }
    }

    const finalName = customerName.trim() || activeUser?.displayName || 'Pelanggan';
    setOrderSubmitting(true);
    try {
      const saved = await submitServerOrder({
        items: [{ productId: product.id, quantity, note }],
        customerName: finalName,
        customerPhone: '',
        deadline: deadline.trim(),
        paymentMethod: 'Transfer Bank',
        notes: note.trim(),
      });
      setPlacedOrder(saved);
      onOrderSubmitted?.(saved);
      triggerWhatsAppLink(saved.waUrl);
    } catch (err: unknown) {
      onOrderClick?.(product.id);
      setOrderError(
        extractFriendlyError(err, 'Gagal mencatat pesanan ke Pesanan Saya. Silakan coba lagi.')
      );
    } finally {
      setOrderSubmitting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleReviewFile = async (file: File | undefined) => {
    if (!file) return;
    setReviewError('');
    try {
      const processed = await processUploadedImage(file);
      setReviewImage(processed);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Format gambar harus PNG, JPG, WebP, atau GIF.'
      );
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess('');

    if (!reviewAuthor.trim()) {
      setReviewError('Mohon isi nama Anda terlebih dahulu.');
      return;
    }
    if (!reviewComment.trim()) {
      setReviewError('Mohon tulis komentar atau ulasan Anda.');
      return;
    }

    setReviewSubmitting(true);
    try {
      const result = await submitProductReview(product.id, {
        authorName: reviewAuthor.trim(),
        rating: reviewRating,
        comment: reviewComment.trim(),
        ...(reviewImage ? { imageUrl: reviewImage } : {}),
      });
      onStoreChange(result.store);
      setReviewAuthor('');
      setReviewRating(5);
      setReviewComment('');
      setReviewImage('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setReviewSuccess(
        result.pendingModeration
          ? 'Terima kasih! Ulasan Anda sudah diterima dan menunggu persetujuan admin sebelum tampil.'
          : 'Terima kasih! Ulasan dan rating Anda sudah ditambahkan.'
      );
    } catch (err: unknown) {
      setReviewError(
        extractFriendlyError(err, 'Gagal mengirim ulasan. Silakan coba lagi.')
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#051326]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-order-title"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#52607A]">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{product.turnaround}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <StarRatingDisplay rating={average} size="sm" />
                <span className="tabular-nums">
                  {count > 0 ? `${average.toFixed(1)} (${count})` : 'Belum ada ulasan'}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums font-semibold text-[#0B1B33]">
                {product.orderCount ?? 0} dipesan
              </span>
            </div>
            <h2
              id="quick-order-title"
              className="truncate font-display text-xl font-bold text-[#0B1B33]"
            >
              {product.name}
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  const shareUrl = `${window.location.origin}${window.location.pathname}?produk=${encodeURIComponent(product.id)}`;
                  await navigator.clipboard.writeText(shareUrl);
                  setLinkCopied(true);
                  window.setTimeout(() => setLinkCopied(false), 2000);
                } catch {
                  setLinkCopied(false);
                }
              }}
              aria-label="Salin tautan paket"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] px-2.5 text-xs font-medium text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer whitespace-nowrap"
            >
              {linkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                  <span className="hidden sm:inline">Tautan Disalin</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Salin Tautan</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail layanan"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52607A] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1B33] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Segmented tabs */}
        <div className="border-b border-[#E2E8F0] px-6 py-3">
          <div className="inline-flex rounded-lg bg-[#F1F5F9] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('order')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'order'
                  ? 'bg-white text-[#0B1B33] shadow-xs'
                  : 'text-[#52607A] hover:text-[#0B1B33]'
              }`}
            >
              Detail & Pesan WA
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reviews')}
              className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'reviews'
                  ? 'bg-white text-[#0B1B33] shadow-xs'
                  : 'text-[#52607A] hover:text-[#0B1B33]'
              }`}
            >
              Rating & Ulasan ({count})
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto p-6">
          {activeTab === 'order' ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              {/* Left column: Artwork & details */}
              <div className="flex flex-col gap-5">
                <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                  <ProductArtwork
                    variant={product.artwork}
                    categoryLabel={product.category}
                    highlight={product.inStock ? product.highlight : 'Habis'}
                    imageUrl={product.imageUrl}
                    altText={product.name}
                  />
                </div>

                <div>
                  <p className="text-sm leading-relaxed text-[#3B4A62]">
                    {product.fullDescription}
                  </p>
                </div>

                <div className="border-t border-[#E2E8F0] pt-4">
                  <h3 className="font-display text-sm font-semibold text-[#0B1B33]">
                    Yang Anda Dapatkan
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-sm text-[#4E5E77]">
                    {product.deliverables.map((item) => (
                      <li key={item} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#B38118]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Right column: Instant WhatsApp Order Form & Live Preview */}
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-4">
                  <div>
                    <p className="text-xs text-[#52607A]">Total Estimasi</p>
                    <p className="font-display text-2xl font-bold tabular-nums text-[#0B1B33]">
                      {formatRupiah(total)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] p-1">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      aria-label="Kurangi jumlah"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-8 text-center text-sm font-semibold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => q + 1)}
                      aria-label="Tambah jumlah"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Nama Anda</span>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Misal: Budi Santoso"
                      className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Target Selesai</span>
                    <input
                      type="text"
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                      placeholder="Misal: 3 Januari 2027"
                      className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block text-sm">
                  <span className="font-medium text-[#0B1B33]">Catatan / Topik Singkat</span>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Format pedoman kampus UI, font Times New Roman..."
                    className="mt-1.5 w-full resize-none rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                  />
                </label>

                {/* Live Automated Message Preview */}
                <div className="rounded-xl border border-[#DCE3EE] bg-[#F6F8FB] p-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2">
                    <span className="text-xs font-semibold text-[#0B1B33]">
                      Pratinjau Pesan Otomatis ke {formatDisplayPhone(settings.whatsappNumber)}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1B33] hover:text-[#B38118] cursor-pointer whitespace-nowrap"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                          <span>Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Salin</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#334155]">
                    {message}
                  </pre>
                </div>

                {/* Actions or Confirmation Receipt */}
                {placedOrder ? (
                  <div className="space-y-3 rounded-xl border border-[#86EFAC] bg-[#F0FDF4] p-4">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
                      <div>
                        <p className="font-display text-sm font-bold text-[#14532D]">
                          Pesanan Masuk Antrian — Menunggu ACC Admin
                        </p>
                        <p className="text-xs text-[#166534]">
                          Simpan kode rahasia di bawah untuk melacak status pesanan Anda di menu{' '}
                          <strong>Lacak Pesanan</strong>.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#86EFAC] bg-white px-3 py-2">
                      <div>
                        <p className="text-[10px] font-medium text-[#52607A]">Kode Lacak Rahasia</p>
                        <p className="font-display text-base font-extrabold tracking-wide tabular-nums text-[#0B1B33]">
                          {placedOrder.code}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(placedOrder.code);
                            setCodeCopied(true);
                            window.setTimeout(() => setCodeCopied(false), 1800);
                          } catch {
                            setCodeCopied(false);
                          }
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs font-semibold text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        {codeCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <a
                        href={placedOrder.waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>Kirim ke WhatsApp</span>
                      </a>
                      {onOpenMyOrders && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenMyOrders();
                          }}
                          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#0B1B33] bg-white px-4 py-2 text-sm font-semibold text-[#0B1B33] hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
                        >
                          Pesanan Saya
                        </button>
                      )}
                      {onTrackOrder && (
                        <button
                          type="button"
                          onClick={() => onTrackOrder(placedOrder.code)}
                          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-semibold text-[#0B1B33] hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
                        >
                          Lacak Status
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    {!currentUser && (
                      <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                        Saat klik <strong>Pesan &amp; Kirim ke WA</strong>, Anda akan diminta login
                        Google sebentar agar pesanan otomatis terdaftar di <strong>Pesanan Saya</strong>{' '}
                        dan bisa di-ACC server.
                      </p>
                    )}
                    {orderError && (
                      <p className="text-xs font-medium text-[#B91C1C]">{orderError}</p>
                    )}
                    <div className="flex flex-col gap-2.5 sm:flex-row">
                      <button
                        type="button"
                        disabled={!product.inStock || orderSubmitting || signingIn}
                        onClick={() => void handleInstantOrder()}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15803D] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {signingIn
                            ? 'Membuka Google...'
                            : orderSubmitting
                              ? 'Mencatat & Membuka WA...'
                              : 'Pesan & Kirim ke WA'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!product.inStock}
                        onClick={() => {
                          onAddToCart(product, quantity, note);
                          onClose();
                        }}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#0B1B33] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1B33] transition-colors hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{product.inStock ? 'Tambah ke Keranjang' : 'Stok Habis'}</span>
                      </button>
                    </div>
                    {!currentUser && product.inStock && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onOrderClick?.(product.id)}
                        className="block text-center text-xs font-medium text-[#52607A] underline underline-offset-4 hover:text-[#0B1B33]"
                      >
                        Atau kirim langsung ke WA tanpa login (tidak tercatat di Pesanan Saya)
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              {/* Left: Review submission form */}
              <form
                onSubmit={handleSubmitReview}
                className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 lg:col-span-5"
              >
                <div>
                  <h3 className="font-display text-base font-bold text-[#0B1B33]">
                    Tulis Rating & Komentar
                  </h3>
                  <p className="mt-0.5 text-xs text-[#52607A]">
                    Bagikan pengalaman atau unggah foto hasil pesanan Anda.
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="block text-sm font-medium text-[#0B1B33]">Rating Paket</span>
                  <StarRatingInput value={reviewRating} onChange={setReviewRating} />
                </div>

                <label className="block text-sm">
                  <span className="font-medium text-[#0B1B33]">Nama Anda *</span>
                  <input
                    type="text"
                    value={reviewAuthor}
                    onChange={(e) => setReviewAuthor(e.target.value)}
                    placeholder="Contoh: Rina Sari"
                    className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-[#0B1B33]">Komentar *</span>
                  <textarea
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Ceritakan kualitas hasil, kecepatan respon, atau pertanyaan Anda..."
                    className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                  />
                </label>

                {/* Photo upload for comment */}
                <div className="space-y-2">
                  <span className="block text-sm font-medium text-[#0B1B33]">
                    Lampirkan Gambar (Opsional)
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => handleReviewFile(e.target.files?.[0])}
                  />
                  {!reviewImage ? (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#94A3B8] bg-white px-3 py-3 text-xs font-medium text-[#334155] transition-colors hover:border-[#0B1B33] hover:text-[#0B1B33] cursor-pointer"
                    >
                      <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Unggah Foto (PNG/JPG/WebP/GIF)</span>
                    </button>
                  ) : (
                    <div className="relative overflow-hidden rounded-lg border border-[#CBD5E1] bg-white p-2">
                      <img
                        src={reviewImage}
                        alt="Pratinjau lampiran ulasan"
                        className="h-32 w-full rounded object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setReviewImage('');
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        aria-label="Hapus foto lampiran"
                        className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0B1B33]/85 text-white hover:bg-[#991B1B] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {reviewError && (
                  <p className="text-xs font-medium text-[#B91C1C]">{reviewError}</p>
                )}
                {reviewSuccess && (
                  <p className="text-xs font-medium text-[#15803D]">{reviewSuccess}</p>
                )}

                <button
                  type="submit"
                  disabled={reviewSubmitting}
                  className="flex min-h-10 w-full items-center justify-center rounded-lg bg-[#071A36] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
                >
                  {reviewSubmitting ? 'Mengirim...' : 'Kirim Rating & Komentar'}
                </button>
              </form>

              {/* Right: Existing reviews list */}
              <div className="space-y-4 lg:col-span-7">
                <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-3">
                  <div>
                    <p className="font-display text-2xl font-bold tabular-nums text-[#0B1B33]">
                      {count > 0 ? average.toFixed(1) : '0.0'}
                      <span className="text-sm font-normal text-[#52607A]"> / 5.0</span>
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[#52607A]">
                      <StarRatingDisplay rating={average} size="md" />
                      <span className="tabular-nums">{count} ulasan</span>
                    </div>
                  </div>
                </div>

                {reviews.length === 0 ? (
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-12 text-center">
                    <p className="font-display text-sm font-semibold text-[#0B1B33]">
                      Belum ada komentar untuk paket ini
                    </p>
                    <p className="mt-1 text-xs text-[#52607A]">
                      Jadilah yang pertama memberikan rating dan ulasan beserta foto.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-4">
                    {reviews.map((rev) => (
                      <li
                        key={rev.id}
                        className="rounded-xl border border-[#E2E8F0] bg-white p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-display text-sm font-semibold text-[#0B1B33]">
                              {rev.authorName}
                            </p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#52607A]">
                              <StarRatingDisplay rating={rev.rating} size="sm" />
                              <span>·</span>
                              <span>{rev.createdAt}</span>
                            </div>
                          </div>
                        </div>

                        <p className="mt-2.5 text-sm leading-relaxed text-[#334155]">
                          {rev.comment}
                        </p>

                        {rev.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(resolveImageUrl(rev.imageUrl))}
                            className="mt-3 block overflow-hidden rounded-lg border border-[#E2E8F0] cursor-pointer"
                            aria-label={`Perbesar foto dari ${rev.authorName}`}
                          >
                            <img
                              src={resolveImageUrl(rev.imageUrl)}
                              alt={`Foto ulasan oleh ${rev.authorName}`}
                              referrerPolicy="no-referrer"
                              className="h-28 w-40 object-cover transition-transform duration-200 hover:scale-105"
                            />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox for viewing review photo full-size */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#051326]/90 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxImage(null);
          }}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Tutup pratinjau gambar"
            className="absolute right-5 top-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Foto ulasan pelanggan ukuran penuh"
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-full rounded-lg object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}

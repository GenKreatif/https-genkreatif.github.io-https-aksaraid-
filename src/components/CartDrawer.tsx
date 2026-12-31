import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  LogIn,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CartItem,
  CustomerOrderInfo,
  PaymentMethod,
  SavedOrder,
  StoreSettings,
} from '../types';
import { extractFriendlyError } from '../firebase';
import { submitServerOrder } from '../utils/api';
import {
  buildWhatsAppOrderMessage,
  buildWhatsAppUrl,
  formatDisplayPhone,
  formatRupiah,
  generateOrderCode,
  triggerWhatsAppLink,
} from '../utils/whatsapp';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  settings: StoreSettings;
  lastOrder: SavedOrder | null;
  currentUser: { uid: string; email: string | null; displayName: string | null } | null;
  onSignInCustomer: () => Promise<unknown>;
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onOrderSubmitted: (order: SavedOrder) => void;
  onTrackOrder?: (orderCode: string) => void;
  onOpenMyOrders?: () => void;
}

const PAYMENT_OPTIONS: PaymentMethod[] = ['Transfer Bank', 'QRIS', 'E-Wallet'];

export function CartDrawer({
  isOpen,
  items,
  settings,
  lastOrder,
  currentUser,
  onSignInCustomer,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderSubmitted,
  onTrackOrder,
  onOpenMyOrders,
}: CartDrawerProps) {
  const [customer, setCustomer] = useState<CustomerOrderInfo>({
    name: currentUser?.displayName || '',
    phone: '',
    deadline: '',
    paymentMethod: 'Transfer Bank',
    notes: '',
  });
  const [copied, setCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [orderCode, setOrderCode] = useState(() => generateOrderCode());
  const [showReceipt, setShowReceipt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [nameError, setNameError] = useState('');
  const [syncError, setSyncError] = useState('');

  const total = useMemo(
    () => items.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [items]
  );

  const message = useMemo(
    () =>
      buildWhatsAppOrderMessage({
        settings,
        items,
        customer,
        orderCode,
      }),
    [settings, items, customer, orderCode]
  );

  const waUrl = buildWhatsAppUrl(settings.whatsappNumber, message);

  if (!isOpen) return null;

  const handleCopy = async (textToCopy: string) => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setNameError('');
    setSyncError('');
    try {
      const user = (await onSignInCustomer()) as { displayName?: string | null } | undefined;
      if (user?.displayName && !customer.name.trim()) {
        setCustomer((c) => ({ ...c, name: user.displayName || '' }));
      }
    } catch (err: unknown) {
      setSyncError(extractFriendlyError(err, 'Gagal login dengan Google.'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleCheckoutSubmit = async () => {
    setNameError('');
    setSyncError('');
    let activeUser = currentUser;
    if (!activeUser) {
      setSigningIn(true);
      try {
        const user = (await onSignInCustomer()) as
          | { uid?: string; email?: string | null; displayName?: string | null }
          | undefined;
        if (user?.displayName && !customer.name.trim()) {
          setCustomer((c) => ({ ...c, name: user.displayName || '' }));
        }
        activeUser = {
          uid: user?.uid || 'google-user',
          email: user?.email ?? null,
          displayName: user?.displayName ?? null,
        };
      } catch (err: unknown) {
        setSyncError(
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

    const finalName = customer.name.trim() || activeUser?.displayName || 'Pelanggan';
    setSubmitting(true);

    try {
      const serverOrder = await submitServerOrder({
        items: items.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          note: item.note,
        })),
        customerName: finalName,
        customerPhone: customer.phone.trim(),
        deadline: customer.deadline.trim(),
        paymentMethod: customer.paymentMethod,
        notes: customer.notes.trim(),
      });
      onOrderSubmitted(serverOrder);
      setShowReceipt(true);
      setOrderCode(generateOrderCode());
      triggerWhatsAppLink(serverOrder.waUrl);
    } catch (err: unknown) {
      setSyncError(
        extractFriendlyError(
          err,
          'Gagal mencatat pesanan ke Pesanan Saya. Silakan coba lagi.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeReceipt = showReceipt ? lastOrder : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#051326]/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Belanja dan Checkout WhatsApp"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="h-5 w-5 text-[#0B1B33]" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#0B1B33]">
              Keranjang Pesanan
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup keranjang"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52607A] transition-colors hover:bg-[#F1F5F9] hover:text-[#0B1B33] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {activeReceipt ? (
            <div className="space-y-5 py-4">
              <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#15803D]" />
                  <div>
                    <h3 className="font-display text-base font-bold text-[#14532D]">
                      Pesanan Masuk Antrian!
                    </h3>
                    <p className="mt-1 text-sm text-[#166534]">
                      Status saat ini: <strong>{activeReceipt.status}</strong>. Simpan kode
                      rahasia di bawah untuk mengecek status ACC dari admin kapan saja.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#86EFAC] bg-white px-3.5 py-2.5">
                  <div>
                    <p className="text-[11px] font-medium text-[#52607A]">Kode Lacak Rahasia</p>
                    <p className="font-display text-lg font-extrabold tracking-wide tabular-nums text-[#0B1B33]">
                      {activeReceipt.code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(activeReceipt.code);
                        setCodeCopied(true);
                        window.setTimeout(() => setCodeCopied(false), 1800);
                      } catch {
                        setCodeCopied(false);
                      }
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD5E1] px-3 py-1.5 text-xs font-semibold text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                  >
                    {codeCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Kode</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {syncError && (
                <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
                  {syncError}
                </p>
              )}

              <div className="rounded-xl border border-[#E2E8F0] p-4">
                <div className="flex items-center justify-between text-xs text-[#52607A]">
                  <span>Ringkasan Pesanan</span>
                  <span>{activeReceipt.createdAt}</span>
                </div>
                <ul className="mt-3 space-y-2 border-b border-[#E2E8F0] pb-3 text-sm text-[#0B1B33]">
                  {activeReceipt.items.map((item) => (
                    <li key={item.name} className="flex items-center justify-between gap-4">
                      <span>
                        {item.quantity}x {item.name}
                      </span>
                      <span className="tabular-nums font-medium">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex items-center justify-between text-sm font-bold text-[#0B1B33]">
                  <span>Total ({activeReceipt.paymentMethod})</span>
                  <span className="tabular-nums">{formatRupiah(activeReceipt.total)}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <a
                  href={activeReceipt.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15803D]"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Buka Ulang WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => handleCopy(activeReceipt.message)}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-medium text-[#0B1B33] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  {copied ? <Check className="h-4 w-4 text-[#16A34A]" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? 'Pesan Tersalin' : 'Salin Teks Pesanan'}</span>
                </button>
                {onOpenMyOrders && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMyOrders();
                    }}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#0B1B33] px-4 py-2 text-sm font-semibold text-[#0B1B33] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <span>Lihat di Pesanan Saya</span>
                  </button>
                )}
                {onTrackOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTrackOrder(activeReceipt.code);
                    }}
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-medium text-[#0B1B33] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <span>Lacak Status ({activeReceipt.code})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowReceipt(false);
                    onClearCart();
                    onClose();
                  }}
                  className="mt-1 text-center text-sm font-medium text-[#52607A] hover:text-[#0B1B33] cursor-pointer"
                >
                  Selesai & Kosongkan Keranjang
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F1F5F9] text-[#52607A]">
                <ShoppingBag className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-display text-base font-semibold text-[#0B1B33]">
                Keranjang masih kosong
              </h3>
              <p className="mt-1 max-w-xs text-sm text-[#52607A]">
                Pilih layanan atau template dari katalog untuk menyusun pesan pesanan otomatis ke
                WhatsApp.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 rounded-lg bg-[#071A36] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2850] cursor-pointer"
              >
                Lihat Katalog
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Itemized List */}
              <ul className="divide-y divide-[#E2E8F0]">
                {items.map((item) => (
                  <li key={item.product.id} className="flex items-start justify-between gap-4 py-4 first:pt-0">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-sm font-semibold text-[#0B1B33]">
                        {item.product.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#52607A] tabular-nums">
                        {formatRupiah(item.product.price)} / {item.product.unit}
                      </p>
                      {item.note && (
                        <p className="mt-1 text-xs text-[#4E5E77]">Catatan: {item.note}</p>
                      )}
                      <div className="mt-2.5 flex items-center gap-3">
                        <div className="inline-flex items-center rounded-lg border border-[#CBD5E1] p-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.product.id, -1)}
                            aria-label={`Kurangi ${item.product.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.product.id, 1)}
                            aria-label={`Tambah ${item.product.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.product.id)}
                          aria-label={`Hapus ${item.product.name}`}
                          className="inline-flex items-center gap-1 text-xs text-[#991B1B] hover:underline cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                    <p className="font-display text-sm font-bold tabular-nums text-[#0B1B33]">
                      {formatRupiah(item.product.price * item.quantity)}
                    </p>
                  </li>
                ))}
              </ul>

              {/* Customer Details */}
              <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
                <h3 className="font-display text-sm font-semibold text-[#0B1B33]">
                  Data Pemesan (Otomatis Masuk Pesan WA)
                </h3>

                <label className="block text-sm">
                  <span className="font-medium text-[#0B1B33]">
                    Nama Lengkap <span className="text-[#B91C1C]">*</span>
                  </span>
                  <input
                    type="text"
                    value={customer.name}
                    onChange={(e) => {
                      setCustomer((c) => ({ ...c, name: e.target.value }));
                      if (nameError) setNameError('');
                    }}
                    placeholder="Contoh: Siti Rahmawati"
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:outline-none ${
                      nameError
                        ? 'border-[#DC2626] focus:border-[#DC2626]'
                        : 'border-[#CBD5E1] focus:border-[#0B1B33]'
                    }`}
                  />
                  {nameError && (
                    <span className="mt-1 block text-xs text-[#B91C1C]">{nameError}</span>
                  )}
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">No. WhatsApp Anda</span>
                    <input
                      type="tel"
                      value={customer.phone}
                      onChange={(e) =>
                        setCustomer((c) => ({ ...c, phone: e.target.value }))
                      }
                      placeholder="0812xxxx"
                      className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium text-[#0B1B33]">Target Selesai</span>
                    <input
                      type="text"
                      value={customer.deadline}
                      onChange={(e) =>
                        setCustomer((c) => ({ ...c, deadline: e.target.value }))
                      }
                      placeholder="Fleksibel / tanggal"
                      className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="text-sm">
                  <span className="font-medium text-[#0B1B33]">Metode Pembayaran</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[#F1F5F9] p-1">
                    {PAYMENT_OPTIONS.map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() =>
                          setCustomer((c) => ({ ...c, paymentMethod: method }))
                        }
                        className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          customer.paymentMethod === method
                            ? 'bg-white text-[#0B1B33] shadow-xs'
                            : 'text-[#52607A] hover:text-[#0B1B33]'
                        }`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block text-sm">
                  <span className="font-medium text-[#0B1B33]">Catatan Tambahan</span>
                  <textarea
                    rows={2}
                    value={customer.notes}
                    onChange={(e) =>
                      setCustomer((c) => ({ ...c, notes: e.target.value }))
                    }
                    placeholder="Instruksi khusus, jumlah halaman, warna slide..."
                    className="mt-1 w-full resize-none rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
                  />
                </label>
              </div>

              {/* Live Message Preview */}
              <div className="rounded-xl border border-[#DCE3EE] bg-[#F6F8FB] p-3.5">
                <div className="flex items-center justify-between gap-2 pb-2">
                  <span className="text-xs font-semibold text-[#0B1B33]">
                    Pesan Otomatis ke {formatDisplayPhone(settings.whatsappNumber)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(message)}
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
                <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#334155]">
                  {message}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        {!activeReceipt && items.length > 0 && (
          <div className="border-t border-[#E2E8F0] bg-white px-6 py-4 space-y-2.5">
            {currentUser ? (
              <p className="text-xs text-[#52607A]">
                Checkout sebagai <strong className="text-[#0B1B33]">{currentUser.email}</strong>
              </p>
            ) : (
              <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                Saat klik <strong>Checkout &amp; Kirim ke WA</strong>, Anda akan diminta login Google
                sebentar agar pesanan otomatis terdaftar di <strong>Pesanan Saya</strong> dan bisa
                di-ACC server.
              </p>
            )}
            {syncError && (
              <p className="text-xs font-medium text-[#B91C1C]">{syncError}</p>
            )}
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-[#52607A]">Total Estimasi</span>
              <span className="font-display text-xl font-bold tabular-nums text-[#0B1B33]">
                {formatRupiah(total)}
              </span>
            </div>
            <button
              type="button"
              disabled={submitting || signingIn}
              onClick={() => void handleCheckoutSubmit()}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15803D] disabled:opacity-60 cursor-pointer"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {signingIn
                  ? 'Membuka Google...'
                  : submitting
                    ? 'Mencatat & Membuka WA...'
                    : 'Checkout & Kirim ke WA'}
              </span>
            </button>
            {!currentUser && (
              <div className="flex flex-col items-center gap-1 pt-0.5">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-[#52607A] underline underline-offset-4 hover:text-[#0B1B33]"
                >
                  Atau kirim langsung ke WA tanpa login (tidak tercatat di Pesanan Saya)
                </a>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleGoogleSignIn()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B1B33] hover:text-[#B38118] cursor-pointer"
                >
                  <LogIn className="h-3 w-3" aria-hidden="true" />
                  <span>Login Google dulu</span>
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

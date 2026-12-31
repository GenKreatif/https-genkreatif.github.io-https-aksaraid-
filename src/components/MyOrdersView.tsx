import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  LogIn,
  LogOut,
  MessageCircle,
  Package,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { extractFriendlyError } from '../firebase';
import type {
  OrderStatus,
  PublicOrderLookup,
  SavedOrder,
  StoreSettings,
} from '../types';
import {
  fetchMyOrders,
  lookupOrderStatus,
  normalizeOrderCode,
  subscribeMyOrders,
} from '../utils/api';
import { buildWhatsAppUrl, formatRupiah } from '../utils/whatsapp';

type FilterTab =
  | 'Semua'
  | 'Dalam Antrian'
  | 'Di-ACC'
  | 'Diproses'
  | 'Selesai'
  | 'Dibatalkan';

interface MyOrdersViewProps {
  settings: StoreSettings;
  currentUser: { uid: string; email: string | null; displayName: string | null } | null;
  onSignInCustomer: () => Promise<unknown>;
  onSignOutCustomer?: () => Promise<unknown>;
  onTrackOrder?: (orderCode: string) => void;
  onBrowseCatalog?: () => void;
  onOrdersCountChange?: (count: number) => void;
}

const PROGRESS_STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'Dalam Antrian', label: 'Antrian' },
  { key: 'Di-ACC', label: 'Di-ACC' },
  { key: 'Diproses', label: 'Diproses' },
  { key: 'Selesai', label: 'Selesai' },
];

const FILTER_TABS: FilterTab[] = [
  'Semua',
  'Dalam Antrian',
  'Di-ACC',
  'Diproses',
  'Selesai',
  'Dibatalkan',
];

function normalizeStatus(status: OrderStatus): Exclude<OrderStatus, 'Baru'> {
  if (status === 'Baru') return 'Dalam Antrian';
  return status;
}

function getStepIndex(status: OrderStatus): number {
  const normalized = normalizeStatus(status);
  if (normalized === 'Dalam Antrian') return 0;
  if (normalized === 'Di-ACC') return 1;
  if (normalized === 'Diproses') return 2;
  if (normalized === 'Selesai') return 3;
  return -1;
}

function getStatusColorClass(status: OrderStatus): string {
  const normalized = normalizeStatus(status);
  if (normalized === 'Selesai') return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
  if (normalized === 'Dibatalkan') return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
  if (normalized === 'Di-ACC' || normalized === 'Diproses') {
    return 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]';
  }
  return 'text-[#92400E] bg-[#FFFBEB] border-[#FDE68A]';
}

function getStatusHint(status: OrderStatus): string {
  const normalized = normalizeStatus(status);
  if (normalized === 'Dalam Antrian') {
    return 'Pesanan masuk antrian dan sedang menunggu ACC dari admin toko.';
  }
  if (normalized === 'Di-ACC') {
    return 'Pesanan sudah di-ACC admin dan masuk jadwal pengerjaan.';
  }
  if (normalized === 'Diproses') {
    return 'Tim sedang mengerjakan pesanan Anda. Pantau terus di sini.';
  }
  if (normalized === 'Selesai') {
    return 'Pesanan selesai! Silakan cek WhatsApp untuk hasil akhir.';
  }
  return 'Pesanan ini telah dibatalkan.';
}

export function MyOrdersView({
  settings,
  currentUser,
  onSignInCustomer,
  onSignOutCustomer,
  onTrackOrder,
  onBrowseCatalog,
  onOrdersCountChange,
}: MyOrdersViewProps) {
  const [orders, setOrders] = useState<SavedOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [filterTab, setFilterTab] = useState<FilterTab>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<PublicOrderLookup | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState('');

  const userUid = currentUser?.uid ?? null;

  useEffect(() => {
    if (!userUid) {
      setOrders([]);
      setError('');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');

    const unsubscribe = subscribeMyOrders(
      userUid,
      (list) => {
        if (!active) return;
        setOrders(list);
        setLoading(false);
        setError('');
        onOrdersCountChange?.(list.length);
      },
      (err) => {
        if (!active) return;
        setLoading(false);
        setError(extractFriendlyError(err, 'Gagal memuat daftar pesanan Anda.'));
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [userUid, onOrdersCountChange]);

  const countsByTab = useMemo(() => {
    const counts: Record<FilterTab, number> = {
      Semua: orders.length,
      'Dalam Antrian': 0,
      'Di-ACC': 0,
      Diproses: 0,
      Selesai: 0,
      Dibatalkan: 0,
    };
    for (const order of orders) {
      const normalized = normalizeStatus(order.status);
      counts[normalized] += 1;
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const raw = searchQuery.trim().toLowerCase();
    const compact = raw.replace(/[^a-z0-9]/g, '');
    const normalized = searchQuery.trim() ? normalizeOrderCode(searchQuery).toLowerCase() : '';
    return orders.filter((order) => {
      const normalizedStatus = normalizeStatus(order.status);
      const matchTab = filterTab === 'Semua' || normalizedStatus === filterTab;
      if (!matchTab) return false;
      if (!raw) return true;
      const codeLower = order.code.toLowerCase();
      const codeCompact = codeLower.replace(/[^a-z0-9]/g, '');
      const inCode =
        codeLower.includes(raw) ||
        codeLower.includes(normalized) ||
        (compact.length > 0 && codeCompact.includes(compact));
      const inItems = order.items.some((it) => it.name.toLowerCase().includes(raw));
      return inCode || inItems;
    });
  }, [orders, filterTab, searchQuery]);

  const handleClearSearch = () => {
    setSearchQuery('');
    setLookupResult(null);
    setLookupError('');
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) {
      setLookupResult(null);
      setLookupError('');
      return;
    }

    const normalized = normalizeOrderCode(raw);
    const isFullCode = /^AKS-\d{6}-\d{4}$/.test(normalized);

    // Check if the order is already in the signed-in user's list
    const localMatch = orders.find(
      (order) =>
        order.code.toUpperCase() === normalized ||
        order.code.replace(/[^A-Z0-9]/gi, '').toUpperCase() ===
          raw.replace(/[^A-Z0-9]/gi, '').toUpperCase()
    );
    if (localMatch) {
      setFilterTab('Semua');
      setLookupResult(null);
      setLookupError('');
      return;
    }

    // If not found locally (or signed out), look up the secret code directly on Firebase
    if (!isFullCode) {
      setLookupResult(null);
      if (!currentUser) {
        setLookupError(
          'Masukkan kode pesanan lengkap untuk melacak langsung (contoh: AKS-261230-1234).'
        );
      } else {
        setLookupError(
          'Tidak ditemukan di akun ini. Untuk mencari pesanan lewat kode, ketik format lengkap AKS-XXXXXX-XXXX.'
        );
      }
      return;
    }

    setLookupLoading(true);
    setLookupError('');
    setLookupResult(null);
    try {
      const data = await lookupOrderStatus(normalized);
      setLookupResult(data);
    } catch (err: unknown) {
      setLookupError(
        extractFriendlyError(err, 'Kode pesanan tidak ditemukan di server.')
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleManualRefresh = async () => {
    if (!userUid) return;
    setRefreshing(true);
    setError('');
    try {
      const list = await fetchMyOrders();
      setOrders(list);
      onOrdersCountChange?.(list.length);
    } catch (err: unknown) {
      setError(extractFriendlyError(err, 'Gagal memperbarui daftar pesanan.'));
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(text);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      setCopiedCode(null);
    }
  };

  const handleGoogleLogin = async () => {
    setSigningIn(true);
    setError('');
    try {
      await onSignInCustomer();
    } catch (err: unknown) {
      setError(extractFriendlyError(err, 'Gagal login dengan Google.'));
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    if (!onSignOutCustomer) return;
    setSigningOut(true);
    setError('');
    try {
      await onSignOutCustomer();
    } catch (err: unknown) {
      setError(extractFriendlyError(err, 'Gagal keluar dari akun Google.'));
    } finally {
      setSigningOut(false);
    }
  };

  const renderSearchBar = () => (
    <form onSubmit={(e) => void handleSearchSubmit(e)} className="space-y-1.5">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (lookupError) setLookupError('');
              if (lookupResult) setLookupResult(null);
            }}
            placeholder={
              currentUser
                ? 'Cari kode (AKS-...) atau nama layanan...'
                : 'Cari lewat kode pesanan (AKS-261230-1234)...'
            }
            aria-label="Cari pesanan saya lewat kode"
            className="min-h-9 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-8 text-xs text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1B33] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={lookupLoading}
          className="min-h-9 rounded-lg bg-[#071A36] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C2850] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {lookupLoading ? 'Mencari...' : 'Cari'}
        </button>
      </div>
      <p className="text-[11px] text-[#64748B]">
        Ketik atau tempel kode rahasia (contoh: <span className="font-medium tabular-nums">AKS-261230-1234</span>) lalu klik <strong>Cari</strong>.
      </p>
      {lookupError && (
        <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
          {lookupError}
        </p>
      )}
    </form>
  );

  const renderLookupResultCard = () => {
    if (!lookupResult) return null;
    const normalized = normalizeStatus(lookupResult.status);
    const activeStep = getStepIndex(lookupResult.status);
    const liveWaUrl = buildWhatsAppUrl(
      settings.whatsappNumber,
      `Halo ${settings.storeName}, saya ingin menanyakan perkembangan pesanan *${lookupResult.code}* (Status saat ini: ${normalized}). Terima kasih.`
    );

    return (
      <div className="overflow-hidden rounded-xl border border-[#BFDBFE] bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-[#DBEAFE] bg-[#EFF6FF] px-4 py-2">
          <p className="text-[11px] font-semibold text-[#1D4ED8]">
            Hasil Pencarian Kode Pesanan
          </p>
          <button
            type="button"
            onClick={() => setLookupResult(null)}
            className="text-[11px] font-medium text-[#1E40AF] hover:underline cursor-pointer"
          >
            Tutup
          </button>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#F1F5F9] bg-[#F8FAFC] px-4 py-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold tabular-nums tracking-wide text-[#0B1B33]">
                {lookupResult.code}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(lookupResult.code)}
                aria-label={`Salin kode ${lookupResult.code}`}
                className="inline-flex h-6 items-center gap-1 rounded border border-[#CBD5E1] bg-white px-1.5 text-[10px] font-medium text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {copiedCode === lookupResult.code ? (
                  <>
                    <Check className="h-3 w-3 text-[#16A34A]" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-[#64748B]">
              Pemesan: {lookupResult.customerDisplay} · {lookupResult.createdAt} ·{' '}
              {lookupResult.paymentMethod}
            </p>
          </div>

          <span
            className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusColorClass(lookupResult.status)}`}
          >
            {normalized}
          </span>
        </div>

        <div className="px-4 pt-3 pb-2 space-y-2">
          {normalized !== 'Dibatalkan' && (
            <div className="grid grid-cols-4 gap-1.5">
              {PROGRESS_STEPS.map((step, idx) => {
                const done = idx <= activeStep;
                const current = idx === activeStep;
                return (
                  <div key={step.key} className="space-y-1">
                    <div
                      className={`h-1.5 rounded-full transition-colors ${
                        done ? 'bg-[#16A34A]' : 'bg-[#E2E8F0]'
                      }`}
                    />
                    <p
                      className={`text-[10px] font-semibold leading-tight ${
                        current
                          ? 'text-[#15803D]'
                          : done
                            ? 'text-[#0B1B33]'
                            : 'text-[#94A3B8]'
                      }`}
                    >
                      {step.label}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-[#52607A]">{getStatusHint(lookupResult.status)}</p>
        </div>

        <ul className="space-y-1.5 border-t border-[#F1F5F9] px-4 py-2.5 text-xs text-[#334155]">
          {lookupResult.items.map((item, idx) => (
            <li key={`${lookupResult.code}-${idx}`} className="flex justify-between gap-3">
              <span className="font-medium text-[#0B1B33]">
                {item.quantity}x {item.name}
              </span>
              <span className="shrink-0 tabular-nums font-medium">
                {formatRupiah(item.subtotal)}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-[#64748B]">Total</span>
            <p className="font-display text-sm font-bold tabular-nums text-[#0B1B33]">
              {formatRupiah(lookupResult.total)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onTrackOrder && (
              <button
                type="button"
                onClick={() => onTrackOrder(lookupResult.code)}
                className="rounded-lg border border-[#0B1B33] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1B33] transition-colors hover:bg-[#F1F5F9] cursor-pointer"
              >
                Lacak Detail
              </button>
            )}
            <a
              href={liveWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#15803D]"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chat WA</span>
            </a>
          </div>
        </div>
      </div>
    );
  };

  if (!currentUser) {
    return (
      <div className="space-y-4">
        {renderSearchBar()}
        {renderLookupResultCard()}

        <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E9EEF5] text-[#0B1B33]">
            <Package className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1B33]">
              Masuk untuk Riwayat Pesanan Otomatis
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#52607A]">
              Login dengan akun Google yang dipakai saat checkout agar semua pesanan Anda tampil
              otomatis tanpa perlu menghafal kode.
            </p>
          </div>
          {error && (
            <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleLogin()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#071A36] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2850] disabled:opacity-60 cursor-pointer"
          >
            <LogIn className="h-4 w-4 text-[#F2C450]" aria-hidden="true" />
            <span>{signingIn ? 'Membuka Google...' : 'Masuk dengan Google'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Account Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-[#64748B]">Akun Google Aktif</p>
          <p className="truncate text-xs font-semibold text-[#0B1B33]">
            {currentUser.displayName ? `${currentUser.displayName} · ` : ''}
            {currentUser.email || 'Pengguna Google'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void handleManualRefresh()}
            aria-label="Muat ulang daftar pesanan"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
          {onSignOutCustomer && (
            <button
              type="button"
              disabled={signingOut}
              onClick={() => void handleGoogleLogout()}
              aria-label="Keluar dari akun Google"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 text-xs font-medium text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </div>

      {/* Always-visible Code & Service Search */}
      {renderSearchBar()}

      {/* Server Code Lookup Result */}
      {renderLookupResultCard()}

      {/* Status Filter Tabs */}
      {orders.length > 0 && (
        <div
          role="tablist"
          aria-label="Filter status pesanan saya"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
            {FILTER_TABS.map((tab) => {
              const isActive = filterTab === tab;
              const count = countsByTab[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setFilterTab(tab)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-[#071A36] bg-[#071A36] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#4E5E77] hover:border-[#CBD5E1] hover:text-[#0B1B33]'
                  }`}
                >
                  <span>{tab}</span>
                  <span
                    className={`tabular-nums text-[10px] font-bold ${
                      isActive ? 'text-[#F2C450]' : 'text-[#64748B]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
          {error}
        </p>
      )}

      {/* Orders List */}
      {loading ? (
        <div className="space-y-3 py-6">
          <div className="h-24 animate-pulse rounded-xl bg-[#F1F5F9]" />
          <div className="h-24 animate-pulse rounded-xl bg-[#F1F5F9]" />
          <p className="text-center text-xs text-[#64748B]">Memuat daftar pesanan Anda...</p>
        </div>
      ) : orders.length === 0 ? (
        lookupResult ? null : (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-10 text-center">
            <Clock className="mx-auto h-7 w-7 text-[#64748B]" aria-hidden="true" />
            <p className="mt-2.5 font-display text-sm font-semibold text-[#0B1B33]">
              Belum ada pesanan pada akun ini
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#52607A]">
              Setiap pesanan yang Anda buat akan langsung tersimpan otomatis di sini lengkap dengan
              kode pelacakan rahasia dan status pengerjaan.
            </p>
            {onBrowseCatalog && (
              <button
                type="button"
                onClick={onBrowseCatalog}
                className="mt-4 inline-flex min-h-9 items-center justify-center rounded-lg bg-[#071A36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C2850] cursor-pointer"
              >
                Jelajahi Katalog
              </button>
            )}
          </div>
        )
      ) : filteredOrders.length === 0 ? (
        lookupResult ? null : (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-8 text-center">
            <p className="font-display text-sm font-semibold text-[#0B1B33]">
              Tidak ada pesanan dengan filter ini
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterTab('Semua');
                handleClearSearch();
              }}
              className="mt-3 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B1B33] hover:bg-[#F1F5F9] cursor-pointer"
            >
              Tampilkan Semua Pesanan
            </button>
          </div>
        )
      ) : (
        <ul className="space-y-3.5">
          {filteredOrders.map((order) => {
            const normalized = normalizeStatus(order.status);
            const activeStep = getStepIndex(order.status);
            const liveWaUrl = buildWhatsAppUrl(
              settings.whatsappNumber,
              `Halo ${settings.storeName}, saya ingin menanyakan perkembangan pesanan *${order.code}* (Status saat ini: ${normalized}). Terima kasih.`
            );

            return (
              <li
                key={order.code}
                className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xs"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#F1F5F9] bg-[#F8FAFC] px-4 py-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold tabular-nums tracking-wide text-[#0B1B33]">
                        {order.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(order.code)}
                        aria-label={`Salin kode ${order.code}`}
                        className="inline-flex h-6 items-center gap-1 rounded border border-[#CBD5E1] bg-white px-1.5 text-[10px] font-medium text-[#334155] hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        {copiedCode === order.code ? (
                          <>
                            <Check className="h-3 w-3 text-[#16A34A]" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-[#64748B]">
                      {order.createdAt} · {order.paymentMethod}
                      {order.deadline ? ` · Target: ${order.deadline}` : ''}
                    </p>
                  </div>

                  <span
                    className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${getStatusColorClass(order.status)}`}
                  >
                    {normalized}
                  </span>
                </div>

                {/* Progress Stepper */}
                <div className="px-4 pt-3 pb-2 space-y-2">
                  {normalized !== 'Dibatalkan' && (
                    <div className="grid grid-cols-4 gap-1.5">
                      {PROGRESS_STEPS.map((step, idx) => {
                        const done = idx <= activeStep;
                        const current = idx === activeStep;
                        return (
                          <div key={step.key} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                done ? 'bg-[#16A34A]' : 'bg-[#E2E8F0]'
                              }`}
                            />
                            <p
                              className={`text-[10px] font-semibold leading-tight ${
                                current
                                  ? 'text-[#15803D]'
                                  : done
                                    ? 'text-[#0B1B33]'
                                    : 'text-[#94A3B8]'
                              }`}
                            >
                              {step.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-[#52607A]">{getStatusHint(order.status)}</p>
                </div>

                {/* Items */}
                <ul className="space-y-1.5 border-t border-[#F1F5F9] px-4 py-2.5 text-xs text-[#334155]">
                  {order.items.map((item, idx) => (
                    <li key={`${order.code}-${idx}`} className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-medium text-[#0B1B33]">
                          {item.quantity}x {item.name}
                        </span>
                        {item.note && (
                          <p className="truncate text-[11px] text-[#64748B]">
                            Catatan: {item.note}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 tabular-nums font-medium">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </li>
                  ))}
                </ul>

                {/* Card Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#FAFBFD] px-4 py-2.5">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#64748B]">
                      Total
                    </span>
                    <p className="font-display text-sm font-bold tabular-nums text-[#0B1B33]">
                      {formatRupiah(order.total)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {onTrackOrder && (
                      <button
                        type="button"
                        onClick={() => onTrackOrder(order.code)}
                        className="rounded-lg border border-[#0B1B33] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1B33] transition-colors hover:bg-[#F1F5F9] cursor-pointer"
                      >
                        Lacak Detail
                      </button>
                    )}
                    <a
                      href={liveWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#15803D]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Chat WA</span>
                    </a>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

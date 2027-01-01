import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  FileCheck2,
  Mail,
  MapPin,
  MessageCircle,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';
import { AdminPanelModal } from './components/AdminPanelModal';
import { CartDrawer } from './components/CartDrawer';
import { HeaderBar } from './components/HeaderBar';
import { HeroSection } from './components/HeroSection';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { MyOrdersDrawer } from './components/MyOrdersDrawer';
import { OfficialSections } from './components/OfficialSections';
import { OrderTrackingModal } from './components/OrderTrackingModal';
import { ProductCard } from './components/ProductCard';
import { QuickOrderModal } from './components/QuickOrderModal';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_EVENTS,
  DEFAULT_FAQS,
  DEFAULT_LEGAL,
  DEFAULT_PORTFOLIO,
  DEFAULT_SETTINGS,
  INITIAL_PRODUCTS,
} from './data/catalog';
import type {
  CartItem,
  Product,
  SavedOrder,
  StorefrontPayload,
} from './types';
import {
  fetchMyOrders,
  fetchStorefront,
  getCachedStorefront,
  recordProductOrderClick,
} from './utils/api';
import {
  BANNER_IMAGE_PATH,
  buildConsultationMessage,
  buildWhatsAppUrl,
  formatDisplayPhone,
  formatRupiah,
} from './utils/whatsapp';

const STORAGE_KEYS = {
  cart: 'aksara_cart_v1',
  lastOrder: 'aksara_last_order_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [store, setStore] = useState<StorefrontPayload>(() => {
    const cached = getCachedStorefront();
    if (cached) return cached;
    return {
      settings: DEFAULT_SETTINGS,
      categories: DEFAULT_CATEGORIES,
      products: INITIAL_PRODUCTS,
      portfolio: DEFAULT_PORTFOLIO,
      faqs: DEFAULT_FAQS,
      legal: DEFAULT_LEGAL,
      events: DEFAULT_EVENTS,
    };
  });
  const [isLoadingStore, setIsLoadingStore] = useState(true);
  const [storeError, setStoreError] = useState<string | null>(null);

  // Admin session token kept strictly in JS memory (never stored in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() =>
    readJson<CartItem[]>(STORAGE_KEYS.cart, [])
  );
  const [lastOrder, setLastOrder] = useState<SavedOrder | null>(() =>
    readJson<SavedOrder | null>(STORAGE_KEYS.lastOrder, null)
  );

  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [quickOrderState, setQuickOrderState] = useState<{
    productId: string;
    tab: 'order' | 'reviews';
  } | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isMyOrdersOpen, setIsMyOrdersOpen] = useState(false);
  const [myOrdersCount, setMyOrdersCount] = useState(0);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [trackState, setTrackState] = useState<{ open: boolean; code: string }>({
    open: false,
    code: '',
  });
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const activeQuickOrderProduct = useMemo(() => {
    if (!quickOrderState) return null;
    return store.products.find((p) => p.id === quickOrderState.productId) ?? null;
  }, [quickOrderState, store.products]);

  const lastStoreSigRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    setIsLoadingStore(true);
    const syncStore = (isInitial = false) => {
      fetchStorefront()
        .then((data) => {
          if (!active) return;
          const sig = JSON.stringify(data);
          if (isInitial || sig !== lastStoreSigRef.current) {
            lastStoreSigRef.current = sig;
            setStore(data);
            setStoreError(null);
            if (!isInitial) {
              const productMap = new Map(data.products.map((p) => [p.id, p]));
              setCart((prev) =>
                prev
                  .filter((entry) => productMap.has(entry.product.id))
                  .map((entry) => ({
                    ...entry,
                    product: productMap.get(entry.product.id)!,
                  }))
              );
            }
          }
        })
        .catch(() => {
          if (!active || !isInitial) return;
          setStoreError(
            'Server katalog sedang tidak terjangkau. Menampilkan data bawaan sementara.'
          );
        })
        .finally(() => {
          if (active && isInitial) setIsLoadingStore(false);
        });
    };

    syncStore(true);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncStore(false);
      }
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncStore(false);
      }
    }, 10_000);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchMyOrders()
      .then((list) => {
        if (active) setMyOrdersCount(list.length);
      })
      .catch(() => {
        // Keep previous count on transient errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Support shareable direct product URLs: /?produk=<id>
  useEffect(() => {
    if (isLoadingStore) return;
    const params = new URLSearchParams(window.location.search);
    const sharedProductId = params.get('produk');
    if (sharedProductId && store.products.some((p) => p.id === sharedProductId)) {
      setQuickOrderState({ productId: sharedProductId, tab: 'order' });
    }
  }, [isLoadingStore, store.products]);

  // Keep browser URL cleanly synced when opening/closing a product modal
  const openProductModal = (product: Product, tab: 'order' | 'reviews' = 'order') => {
    setQuickOrderState({ productId: product.id, tab });
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('produk', product.id);
      window.history.replaceState({}, '', nextUrl.toString());
    } catch {
      // Ignore history API errors inside restricted frames
    }
  };

  const closeProductModal = () => {
    setQuickOrderState(null);
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('produk');
      window.history.replaceState({}, '', nextUrl.toString());
    } catch {
      // Ignore history API errors
    }
  };

  useEffect(() => {
    if (
      selectedCategory !== 'Semua' &&
      !store.categories.includes(selectedCategory)
    ) {
      setSelectedCategory('Semua');
    }
  }, [store.categories, selectedCategory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (lastOrder) {
        localStorage.setItem(STORAGE_KEYS.lastOrder, JSON.stringify(lastOrder));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [lastOrder]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const categoryTabs = useMemo(
    () => ['Semua', ...store.categories],
    [store.categories]
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return store.products.filter((item) => {
      const matchCategory =
        selectedCategory === 'Semua' || item.category === selectedCategory;
      const matchQuery =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.shortDescription.toLowerCase().includes(query);
      return matchCategory && matchQuery;
    });
  }, [store.products, selectedCategory, searchQuery]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const consultationUrl = buildWhatsAppUrl(
    store.settings.whatsappNumber,
    buildConsultationMessage(store.settings)
  );

  const handleAddToCart = (product: Product, quantity = 1, note = '') => {
    if (!product.inStock) return;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? {
                ...item,
                quantity: item.quantity + quantity,
                note: note.trim() || item.note,
              }
            : item
        );
      }
      return [...prev, { product, quantity, note: note.trim() }];
    });
    setToastMessage(`"${product.name}" ditambahkan ke keranjang.`);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const handleStoreUpdate = (nextStore: StorefrontPayload) => {
    lastStoreSigRef.current = JSON.stringify(nextStore);
    setStore(nextStore);
    const productMap = new Map(nextStore.products.map((p) => [p.id, p]));
    setCart((prev) =>
      prev
        .filter((entry) => productMap.has(entry.product.id))
        .map((entry) => ({
          ...entry,
          product: productMap.get(entry.product.id)!,
        }))
    );
  };

  const handleRecordOrderClick = (productId: string) => {
    setStore((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === productId ? { ...p, orderCount: (p.orderCount ?? 0) + 1 } : p
      ),
    }));
    void recordProductOrderClick(productId).catch(() => {
      // Ignore transient network errors so WhatsApp navigation is never blocked
    });
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-[#0B1B33]">
      {/* Sticky Top Bar with user's provided banner photo as background */}
      <HeaderBar
        storeName={store.settings.storeName}
        cartCount={cartCount}
        myOrdersCount={myOrdersCount}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenMyOrders={() => setIsMyOrdersOpen(true)}
        onOpenTrack={() => setTrackState({ open: true, code: lastOrder?.code ?? '' })}
        onOpenSettings={() => setIsAdminOpen(true)}
      />

      <main>
        {/* Unified auto-sliding banner showcase (AKSARA.ID ↔ Event Promo) & primary WA CTA */}
        <HeroSection
          settings={store.settings}
          events={store.events ?? []}
          onOpenMyOrders={() => setIsMyOrdersOpen(true)}
          onOpenSettings={() => setIsAdminOpen(true)}
        />

        {/* Featured Catalog Section */}
        <section
          id="katalog"
          className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-16"
        >
          <div className="flex flex-col gap-6 border-b border-[#E2E8F0] pb-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B1B33] sm:text-3xl">
                Katalog Layanan & Produk
              </h2>
              <p className="mt-1.5 text-sm text-[#4E5E77]">
                Klik tombol <strong>Pesan WA</strong> untuk pesan instan satu produk, atau{' '}
                <strong>Keranjang</strong> untuk menggabungkan beberapa pesanan sekaligus.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari layanan atau produk..."
                aria-label="Cari layanan atau produk"
                className="min-h-10 w-full rounded-lg border border-[#CBD5E1] bg-white pl-9 pr-8 text-sm text-[#0B1B33] placeholder:text-[#94A3B8] focus:border-[#0B1B33] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1B33] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {storeError && (
            <div className="mt-5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-sm text-[#92400E]">
              {storeError}
            </div>
          )}

          {/* Interactive Filter Tabs */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Filter kategori produk"
              className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#E9EEF5] p-1"
            >
              {categoryTabs.map((category) => {
                const isActive = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedCategory(category)}
                    className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#0B1B33] shadow-xs'
                        : 'text-[#4E5E77] hover:text-[#0B1B33]'
                    }`}
                  >
                    {category}
                  </button>
                );
              })}
            </div>

            <p className="text-sm text-[#52607A] tabular-nums">
              {isLoadingStore
                ? 'Memuat katalog...'
                : `Menampilkan ${filteredProducts.length} item`}
            </p>
          </div>

          {store.settings.discount?.enabled && store.settings.discount.value > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2 border-l-4 border-[#B91C1C] bg-[#FEF2F2] px-4 py-2.5 text-sm text-[#7F1D1D]">
              <Tag className="h-4 w-4 shrink-0 text-[#B91C1C]" aria-hidden="true" />
              <span className="font-semibold">
                {store.settings.discount.label || 'Promo Spesial'}:
              </span>
              <span className="font-bold tabular-nums">
                {store.settings.discount.type === 'percent'
                  ? `Diskon ${store.settings.discount.value}%`
                  : `Potongan ${formatRupiah(store.settings.discount.value)}`}
              </span>
              {store.settings.discount.note && (
                <span className="text-[#991B1B]">· {store.settings.discount.note}</span>
              )}
            </div>
          )}

          {/* Product Grid */}
          {filteredProducts.length > 0 ? (
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  storeDiscount={store.settings.discount}
                  onAddToCart={(p) => handleAddToCart(p, 1, '')}
                  onQuickOrder={(p, tab = 'order') => openProductModal(p, tab)}
                />
              ))}
            </div>
          ) : (
            <div className="mt-8 rounded-xl border border-[#E2E8F0] bg-white px-6 py-14 text-center">
              <p className="font-display text-base font-semibold text-[#0B1B33]">
                Produk atau layanan tidak ditemukan
              </p>
              <p className="mt-1 text-sm text-[#52607A]">
                Coba ubah kata kunci pencarian atau pilih kategori lain.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('Semua');
                  setSearchQuery('');
                }}
                className="mt-4 rounded-lg bg-[#071A36] px-4 py-2 text-sm font-medium text-white hover:bg-[#0C2850] cursor-pointer"
              >
                Tampilkan Semua
              </button>
            </div>
          )}
        </section>

        {/* Order Process & Brand Values Section */}
        <section
          id="cara-pesan"
          className="border-t border-[#E2E8F0] bg-white py-14 lg:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B1B33] sm:text-3xl">
                  Cara Pemesanan & Pelacakan Resmi
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#4E5E77]">
                  Tanpa perlu login, setiap pesanan otomatis masuk ke menu{' '}
                  <strong>Pesanan Saya</strong> di perangkat ini lengkap dengan kode rahasia yang
                  tersimpan di server.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsMyOrdersOpen(true)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#071A36] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0C2850] whitespace-nowrap cursor-pointer"
                >
                  Pesanan Saya{myOrdersCount > 0 ? ` (${myOrdersCount})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setTrackState({ open: true, code: lastOrder?.code ?? '' })}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-[#0B1B33] px-4 py-2 text-sm font-semibold text-[#0B1B33] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap cursor-pointer"
                >
                  Lacak Kode Rahasia
                </button>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-3">
              <div>
                <p className="font-display text-sm font-bold text-[#B38118] tabular-nums">01</p>
                <h3 className="mt-2 font-display text-lg font-semibold text-[#0B1B33]">
                  Pilih Layanan atau Produk
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4E5E77]">
                  Telusuri katalog, cek rating & ulasan pelanggan sebelumnya, lalu tentukan paket
                  sesuai kebutuhan Anda.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#B38118] tabular-nums">02</p>
                <h3 className="mt-2 font-display text-lg font-semibold text-[#0B1B33]">
                  Kirim Pesan Otomatis ke WA
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4E5E77]">
                  Isi nama dan catatan singkat. Sistem menyusun ID pesanan unik dan rincian biaya
                  langsung siap kirim ke WhatsApp.
                </p>
              </div>
              <div>
                <p className="font-display text-sm font-bold text-[#B38118] tabular-nums">03</p>
                <h3 className="mt-2 font-display text-lg font-semibold text-[#0B1B33]">
                  Pantau Progres Real-Time
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4E5E77]">
                  Masukkan kode pesanan Anda di menu <strong>Lacak Pesanan</strong> kapan saja
                  untuk memeriksa status pengerjaan.
                </p>
              </div>
            </div>

            <div
              id="keunggulan"
              className="mt-14 grid grid-cols-1 gap-6 border-t border-[#E2E8F0] pt-10 sm:grid-cols-3"
            >
              <div className="flex items-start gap-3.5">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#0B1B33]" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#0B1B33]">
                    Pengerjaan Tepat Waktu
                  </h3>
                  <p className="mt-1 text-sm text-[#4E5E77]">
                    Jadwal pengerjaan disepakati jelas di awal melalui percakapan WhatsApp.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0B1B33]" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#0B1B33]">
                    Kualitas Rapi & Terstruktur
                  </h3>
                  <p className="mt-1 text-sm text-[#4E5E77]">
                    Setiap produk dan layanan diperiksa dengan cermat sebelum dikirimkan.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0B1B33]" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#0B1B33]">
                    Kerahasiaan & Legalitas Jelas
                  </h3>
                  <p className="mt-1 text-sm text-[#4E5E77]">
                    Dilengkapi kebijakan privasi, ketentuan layanan, serta jaminan keamanan berkas.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Official FAQ Section */}
        <OfficialSections faqs={store.faqs} />
      </main>

      {/* Official Footer echoing user's banner image softly */}
      <footer
        className="border-t border-[#EAB949]/35 bg-[#061830] text-white"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(5, 19, 38, 0.90) 0%, rgba(5, 19, 38, 0.95) 100%), url('${BANNER_IMAGE_PATH}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="md:col-span-5">
              <p className="font-display text-xl font-extrabold tracking-tight text-white">
                {store.settings.storeName.includes('.') ? (
                  <>
                    {store.settings.storeName.split('.')[0]}
                    <span className="text-[#F2C450]">
                      .{store.settings.storeName.split('.').slice(1).join('.')}
                    </span>
                  </>
                ) : (
                  store.settings.storeName
                )}
              </p>
              <p className="mt-1.5 text-sm italic text-[#DCE5F2]">
                Kreativitas dalam Karya, Kualitas dalam Setiap Kata.
              </p>
              <div className="mt-4 space-y-1.5 text-xs text-[#B8C6DA]">
                <p className="tabular-nums">
                  WhatsApp: {formatDisplayPhone(store.settings.whatsappNumber)} ·{' '}
                  {store.settings.operatingHours}
                </p>
                {store.settings.email && (
                  <p className="flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-[#F2C450]" aria-hidden="true" />
                    <a
                      href={`mailto:${store.settings.email}`}
                      className="hover:text-white underline-offset-2 hover:underline"
                    >
                      {store.settings.email}
                    </a>
                  </p>
                )}
                {store.settings.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#F2C450]" aria-hidden="true" />
                    <span>{store.settings.address}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-sm">
              <p className="font-display text-xs font-semibold text-[#F2C450]">Navigasi Resmi</p>
              <ul className="space-y-2 text-[#CBD6E6]">
                <li>
                  <button
                    type="button"
                    onClick={() => setIsMyOrdersOpen(true)}
                    className="hover:text-white cursor-pointer"
                  >
                    Pesanan Saya
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setTrackState({ open: true, code: lastOrder?.code ?? '' })}
                    className="hover:text-white cursor-pointer"
                  >
                    Lacak Status Pesanan
                  </button>
                </li>
                <li>
                  <a href="#faq" className="hover:text-white">
                    Pertanyaan Umum (FAQ)
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTab('terms')}
                    className="hover:text-white cursor-pointer"
                  >
                    Syarat & Ketentuan
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTab('privacy')}
                    className="hover:text-white cursor-pointer"
                  >
                    Kebijakan Privasi
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setLegalTab('refund')}
                    className="hover:text-white cursor-pointer"
                  >
                    Kebijakan Revisi & Refund
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-3">
              <p className="font-display text-xs font-semibold text-[#F2C450]">
                Terhubung dengan Kami
              </p>
              <div className="flex flex-wrap gap-2.5">
                <a
                  href={consultationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#15803D] whitespace-nowrap"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={() => setIsAdminOpen(true)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/25 px-4 py-2 text-sm font-medium text-white transition-colors hover:border-[#F2C450] hover:text-[#F2C450] whitespace-nowrap cursor-pointer"
                >
                  <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Kelola Toko</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#CBD6E6]">
                {store.settings.instagram && (
                  <a
                    href={store.settings.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#F2C450] underline underline-offset-4"
                  >
                    Instagram
                  </a>
                )}
                {store.settings.tiktok && (
                  <a
                    href={store.settings.tiktok}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-[#F2C450] underline underline-offset-4"
                  >
                    TikTok
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 border-t border-white/10 pt-5 text-xs text-[#9AA9C1]">
            © {new Date().getFullYear()} {store.settings.storeName}. Seluruh pemesanan diproses
            langsung melalui WhatsApp resmi toko.
          </div>
        </div>
      </footer>

      {/* Compact Floating WhatsApp Quick Access Button */}
      <a
        href={consultationUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Konsultasi langsung via WhatsApp"
        className="fixed bottom-5 right-5 z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#16A34A] text-white shadow-lg transition-transform duration-150 hover:scale-105 hover:bg-[#15803D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1B33]"
      >
        <MessageCircle className="h-6 w-6" aria-hidden="true" />
      </a>

      {/* Cart Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-[#071A36] px-4 py-2.5 text-sm font-medium text-white shadow-xl"
        >
          <Check className="h-4 w-4 shrink-0 text-[#F2C450]" aria-hidden="true" />
          <span className="whitespace-nowrap">{toastMessage}</span>
          <button
            type="button"
            onClick={() => {
              setToastMessage(null);
              setIsCartOpen(true);
            }}
            className="ml-2 font-semibold text-[#F2C450] underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            Buka
          </button>
        </div>
      )}

      {/* Quick Order, Product Detail & Reviews Modal */}
      {activeQuickOrderProduct && quickOrderState && (
        <QuickOrderModal
          product={activeQuickOrderProduct}
          settings={store.settings}
          initialTab={quickOrderState.tab}
          onClose={closeProductModal}
          onAddToCart={handleAddToCart}
          onOrderClick={handleRecordOrderClick}
          onOrderSubmitted={(order) => {
            setLastOrder(order);
            setMyOrdersCount((prev) => prev + 1);
            const qtyMap = new Map<string, number>();
            for (const it of order.items) {
              if (!it.productId) continue;
              qtyMap.set(it.productId, (qtyMap.get(it.productId) ?? 0) + it.quantity);
            }
            if (qtyMap.size > 0) {
              setStore((prev) => ({
                ...prev,
                products: prev.products.map((p) =>
                  qtyMap.has(p.id)
                    ? { ...p, orderCount: (p.orderCount ?? 0) + (qtyMap.get(p.id) ?? 0) }
                    : p
                ),
              }));
            }
          }}
          onTrackOrder={(orderCode) => {
            closeProductModal();
            setTrackState({ open: true, code: orderCode });
          }}
          onOpenMyOrders={() => setIsMyOrdersOpen(true)}
          onStoreChange={handleStoreUpdate}
        />
      )}

      {/* Multi-Item Shopping Cart & WhatsApp Checkout Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        items={cart}
        settings={store.settings}
        lastOrder={lastOrder}
        onClose={() => setIsCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onOrderSubmitted={(order) => {
          setLastOrder(order);
          setMyOrdersCount((prev) => prev + 1);
          const qtyMap = new Map<string, number>();
          for (const it of order.items) {
            if (!it.productId) continue;
            qtyMap.set(it.productId, (qtyMap.get(it.productId) ?? 0) + it.quantity);
          }
          if (qtyMap.size > 0) {
            setStore((prev) => ({
              ...prev,
              products: prev.products.map((p) =>
                qtyMap.has(p.id)
                  ? { ...p, orderCount: (p.orderCount ?? 0) + (qtyMap.get(p.id) ?? 0) }
                  : p
              ),
            }));
          }
        }}
        onTrackOrder={(orderCode) => setTrackState({ open: true, code: orderCode })}
        onOpenMyOrders={() => setIsMyOrdersOpen(true)}
      />

      {/* Dedicated Pesanan Saya Drawer */}
      <MyOrdersDrawer
        isOpen={isMyOrdersOpen}
        settings={store.settings}
        onClose={() => setIsMyOrdersOpen(false)}
        onTrackOrder={(orderCode) => setTrackState({ open: true, code: orderCode })}
        onOrdersCountChange={setMyOrdersCount}
      />

      {/* Order Tracking Modal */}
      {trackState.open && (
        <OrderTrackingModal
          settings={store.settings}
          initialCode={trackState.code}
          onClose={() => setTrackState({ open: false, code: '' })}
        />
      )}

      {/* Legal & Policies Modal */}
      {legalTab && (
        <LegalModal
          storeName={store.settings.storeName}
          legal={store.legal}
          activeTab={legalTab}
          onTabChange={setLegalTab}
          onClose={() => setLegalTab(null)}
        />
      )}

      {/* Server-Backed Admin Panel Modal */}
      {isAdminOpen && (
        <AdminPanelModal
          store={store}
          token={adminToken}
          onTokenChange={setAdminToken}
          onStoreChange={handleStoreUpdate}
          onClose={() => setIsAdminOpen(false)}
        />
      )}
    </div>
  );
}

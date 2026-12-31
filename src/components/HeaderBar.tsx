import { Package, ShoppingBag } from 'lucide-react';
import { BANNER_IMAGE_PATH } from '../utils/whatsapp';

interface HeaderBarProps {
  storeName: string;
  cartCount: number;
  myOrdersCount?: number;
  onOpenCart: () => void;
  onOpenMyOrders: () => void;
  onOpenTrack: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  storeName,
  cartCount,
  myOrdersCount = 0,
  onOpenCart,
  onOpenMyOrders,
  onOpenTrack,
  onOpenSettings,
}: HeaderBarProps) {
  return (
    <header
      className="sticky top-0 z-40 w-full border-b border-[#EAB949]/35 bg-[#061830] shadow-md"
      style={{
        backgroundImage: `linear-gradient(90deg, rgba(5, 19, 38, 0.88) 0%, rgba(7, 26, 54, 0.72) 50%, rgba(5, 19, 38, 0.90) 100%), url('${BANNER_IMAGE_PATH}')`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#beranda"
          className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F2C450]"
        >
          {storeName.includes('.') ? (
            <>
              {storeName.split('.')[0]}
              <span className="text-[#F2C450]">.{storeName.split('.').slice(1).join('.')}</span>
            </>
          ) : (
            storeName
          )}
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-white/90"
        >
          <a
            href="#katalog"
            className="hover:text-[#F2C450] transition-colors whitespace-nowrap shrink-0"
          >
            Katalog
          </a>
          <a
            href="#portofolio"
            className="hover:text-[#F2C450] transition-colors whitespace-nowrap shrink-0"
          >
            Portofolio
          </a>
          <button
            type="button"
            onClick={onOpenMyOrders}
            className="inline-flex items-center gap-1.5 hover:text-[#F2C450] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Pesanan Saya</span>
            {myOrdersCount > 0 && (
              <span className="tabular-nums text-xs font-bold text-[#F2C450]">
                ({myOrdersCount})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenTrack}
            className="hover:text-[#F2C450] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Lacak
          </button>
          <a
            href="#faq"
            className="hover:text-[#F2C450] transition-colors whitespace-nowrap shrink-0"
          >
            FAQ
          </a>
          <button
            type="button"
            onClick={onOpenSettings}
            className="hover:text-[#F2C450] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kelola Toko
          </button>
        </nav>

        {/* Zone 3: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMyOrders}
            aria-label="Buka Pesanan Saya"
            className="md:hidden inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/25 px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[#F2C450] hover:text-[#F2C450] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Package className="h-4 w-4 shrink-0 text-[#F2C450]" aria-hidden="true" />
            <span>Pesanan</span>
            {myOrdersCount > 0 && (
              <span className="tabular-nums font-bold text-[#F2C450]">({myOrdersCount})</span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#F2C450] px-3.5 sm:px-4 py-2 text-sm font-semibold text-[#061830] shadow-sm transition-colors hover:bg-[#F8DC88] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Keranjang</span>
            {cartCount > 0 && (
              <span className="tabular-nums font-bold">({cartCount})</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

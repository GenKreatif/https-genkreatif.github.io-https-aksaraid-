import { MessageCircle, Plus } from 'lucide-react';
import type { Product, StoreDiscount } from '../types';
import { getProductPricing } from '../utils/discount';
import { formatRupiah } from '../utils/whatsapp';
import { ProductArtwork } from './ProductArtwork';
import { computeRatingStats, StarRatingDisplay } from './StarRating';

interface ProductCardProps {
  product: Product;
  storeDiscount?: StoreDiscount;
  onAddToCart: (product: Product) => void;
  onQuickOrder: (product: Product, initialTab?: 'order' | 'reviews') => void;
}

export function ProductCard({
  product,
  storeDiscount,
  onAddToCart,
  onQuickOrder,
}: ProductCardProps) {
  const { average, count } = computeRatingStats(product.reviews);
  const pricing = getProductPricing(product, storeDiscount);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      {/* Clickable visual cover opens product detail & quick WA order */}
      <button
        type="button"
        onClick={() => onQuickOrder(product, 'order')}
        className="block w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#D9A52D]"
        aria-label={`Lihat detail ${product.name}`}
      >
        <ProductArtwork
          variant={product.artwork}
          categoryLabel={product.category}
          highlight={product.inStock ? product.highlight : 'Habis'}
          imageUrl={product.imageUrl}
          altText={product.name}
        />
      </button>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-2 text-xs text-[#52607A]">
          <span>{product.turnaround}</span>
          <span aria-hidden="true">·</span>
          <span>{product.inStock ? product.revisions : 'Stok sementara habis'}</span>
        </div>

        <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-[#0B1B33]">
          <button
            type="button"
            onClick={() => onQuickOrder(product, 'order')}
            className="text-left transition-colors hover:text-[#B38118] cursor-pointer"
          >
            {product.name}
          </button>
        </h3>

        {/* Unboxed star rating, review count & order count */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52607A]">
          <button
            type="button"
            onClick={() => onQuickOrder(product, 'reviews')}
            className="inline-flex items-center gap-1.5 transition-colors hover:text-[#0B1B33] cursor-pointer"
            aria-label={`Lihat rating dan komentar untuk ${product.name}`}
          >
            <StarRatingDisplay rating={average} size="sm" />
            {count > 0 ? (
              <span className="tabular-nums">
                <strong className="font-semibold text-[#0B1B33]">{average.toFixed(1)}</strong>{' '}
                · {count} ulasan
              </span>
            ) : (
              <span>Belum ada ulasan</span>
            )}
          </button>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums font-medium text-[#0B1B33]">
            {product.orderCount ?? 0} dipesan
          </span>
        </div>

        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#4E5E77]">
          {product.shortDescription}
        </p>

        <div className="mt-auto pt-5">
          <div className="flex items-baseline justify-between border-t border-[#EDF1F7] pt-4">
            <div className="min-w-0">
              {pricing.hasDiscount && (
                <div className="mb-0.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span className="text-[#64748B] line-through">
                    {formatRupiah(pricing.originalUnit)}
                  </span>
                  <span className="font-semibold text-[#B91C1C]">
                    -{pricing.discountPercent}%
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-baseline">
                <span className="font-display text-lg font-bold tabular-nums text-[#0B1B33]">
                  {formatRupiah(pricing.finalUnit)}
                </span>
                <span className="ml-1.5 text-xs text-[#52607A]">/ {product.unit}</span>
              </div>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!product.inStock}
              onClick={() => onAddToCart(product)}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-medium text-[#0B1B33] transition-colors hover:border-[#0B1B33] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{product.inStock ? 'Keranjang' : 'Habis'}</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickOrder(product, 'order')}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#15803D] whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Pesan WA</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

import type { Product, StoreDiscount } from '../types.ts';

export const DEFAULT_STORE_DISCOUNT: StoreDiscount = {
  enabled: false,
  label: '',
  type: 'percent',
  value: 0,
  note: '',
};

function cleanPlainText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * Normalizes and bounds-checks a custom store-wide discount payload.
 * Percent discounts are clamped to 0..90%, fixed discounts to 0..100,000,000 IDR.
 */
export function sanitizeStoreDiscount(raw: unknown): StoreDiscount {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STORE_DISCOUNT };
  }
  const obj = raw as Record<string, unknown>;
  const type: 'percent' | 'fixed' = obj.type === 'fixed' ? 'fixed' : 'percent';
  const numeric = Number(obj.value);
  const safeValue = Number.isFinite(numeric)
    ? type === 'percent'
      ? Math.max(0, Math.min(90, Math.round(numeric * 100) / 100))
      : Math.max(0, Math.min(100_000_000, Math.round(numeric)))
    : 0;
  const label = cleanPlainText(obj.label, 80);
  const note = cleanPlainText(obj.note, 160);
  const enabled = Boolean(obj.enabled) && safeValue > 0;

  return {
    enabled,
    label,
    type,
    value: safeValue,
    ...(note ? { note } : {}),
  };
}

/**
 * Normalizes an optional per-product percentage discount (0..90).
 * Returns undefined when unset or zero so the store-wide promo applies cleanly.
 */
export function sanitizeProductDiscountPercent(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  const clamped = Math.min(90, Math.round(num * 100) / 100);
  return clamped > 0 ? clamped : undefined;
}

export interface ProductPricing {
  originalUnit: number;
  finalUnit: number;
  discountPercent: number;
  discountLabel: string;
  hasDiscount: boolean;
  source: 'product' | 'store' | 'none';
}

export function getProductPricing(
  product: Pick<Product, 'price' | 'discountPercent'>,
  storeDiscount?: StoreDiscount
): ProductPricing {
  const originalUnit = Math.max(0, Math.round(Number(product.price) || 0));
  const productPct = sanitizeProductDiscountPercent(product.discountPercent);

  if (productPct && productPct > 0) {
    const finalUnit = Math.max(0, Math.round(originalUnit * (1 - productPct / 100)));
    return {
      originalUnit,
      finalUnit,
      discountPercent: productPct,
      discountLabel: `Diskon ${productPct}%`,
      hasDiscount: finalUnit < originalUnit,
      source: 'product',
    };
  }

  if (
    storeDiscount &&
    storeDiscount.enabled &&
    storeDiscount.type === 'percent' &&
    storeDiscount.value > 0
  ) {
    const pct = Math.min(90, storeDiscount.value);
    const finalUnit = Math.max(0, Math.round(originalUnit * (1 - pct / 100)));
    return {
      originalUnit,
      finalUnit,
      discountPercent: pct,
      discountLabel: storeDiscount.label || `Promo ${pct}%`,
      hasDiscount: finalUnit < originalUnit,
      source: 'store',
    };
  }

  return {
    originalUnit,
    finalUnit: originalUnit,
    discountPercent: 0,
    discountLabel: '',
    hasDiscount: false,
    source: 'none',
  };
}

export interface OrderPricingLine {
  product: Product;
  quantity: number;
  note: string;
  originalUnit: number;
  finalUnit: number;
  originalSubtotal: number;
  finalSubtotal: number;
  discountPercent: number;
  discountLabel: string;
}

export interface OrderTotals {
  lines: OrderPricingLine[];
  subtotal: number;
  discountAmount: number;
  discountLabel: string;
  fixedOrderDiscount: number;
  total: number;
}

/**
 * Computes consistent order totals on both client and server.
 * Per-item percentage discount overrides store-wide percentage discount to avoid double-discounting.
 * Store-wide fixed Rupiah discount subtracts cleanly from the resulting order subtotal.
 */
export function computeOrderTotals(
  items: { product: Product; quantity: number; note: string }[],
  storeDiscount?: StoreDiscount
): OrderTotals {
  const safeStoreDiscount = sanitizeStoreDiscount(storeDiscount);
  let subtotal = 0;
  let afterUnitDiscount = 0;
  let hasProductDiscount = false;
  let usedStorePercent = false;

  const lines: OrderPricingLine[] = items.map((entry) => {
    const qty = Math.max(1, Math.floor(Number(entry.quantity) || 1));
    const pricing = getProductPricing(entry.product, safeStoreDiscount);
    const originalSubtotal = pricing.originalUnit * qty;
    const finalSubtotal = pricing.finalUnit * qty;
    subtotal += originalSubtotal;
    afterUnitDiscount += finalSubtotal;
    if (pricing.source === 'product' && pricing.hasDiscount) hasProductDiscount = true;
    if (pricing.source === 'store' && pricing.hasDiscount) usedStorePercent = true;

    return {
      product: entry.product,
      quantity: qty,
      note: entry.note,
      originalUnit: pricing.originalUnit,
      finalUnit: pricing.finalUnit,
      originalSubtotal,
      finalSubtotal,
      discountPercent: pricing.discountPercent,
      discountLabel: pricing.discountLabel,
    };
  });

  const fixedOrderDiscount =
    safeStoreDiscount.enabled && safeStoreDiscount.type === 'fixed' && safeStoreDiscount.value > 0
      ? Math.min(afterUnitDiscount, Math.round(safeStoreDiscount.value))
      : 0;

  const total = Math.max(0, afterUnitDiscount - fixedOrderDiscount);
  const discountAmount = Math.max(0, subtotal - total);

  let discountLabel = '';
  if (discountAmount > 0) {
    if (fixedOrderDiscount > 0) {
      discountLabel = safeStoreDiscount.label || 'Potongan Promo';
    } else if (usedStorePercent && !hasProductDiscount) {
      discountLabel = safeStoreDiscount.label || `Diskon ${safeStoreDiscount.value}%`;
    } else if (usedStorePercent && hasProductDiscount) {
      discountLabel = safeStoreDiscount.label
        ? `${safeStoreDiscount.label} & Diskon Produk`
        : 'Diskon Promo & Produk';
    } else {
      discountLabel = 'Diskon Produk';
    }
  }

  return {
    lines,
    subtotal,
    discountAmount,
    discountLabel,
    fixedOrderDiscount,
    total,
  };
}

import type { CartItem, CustomerOrderInfo, Product, StoreSettings } from '../types';
import { computeOrderTotals } from './discount';

export const BANNER_IMAGE_PATH = `${import.meta.env.BASE_URL}assets/aistudio/WhatsApp_Image_2026-12-31_at_08.12.19_25d381e0.jpeg`;

export function sanitizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '6281234567890';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function formatDisplayPhone(sanitized: string): string {
  const clean = sanitizePhone(sanitized);
  if (clean.startsWith('62') && clean.length >= 10) {
    const rest = clean.slice(2);
    const p1 = rest.slice(0, 3);
    const p2 = rest.slice(3, 7);
    const p3 = rest.slice(7);
    return `+62 ${p1}-${p2}${p3 ? `-${p3}` : ''}`;
  }
  return `+${clean}`;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function generateOrderCode(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `AKS-${yy}${mm}${dd}-${rand}`;
}

export function buildWhatsAppOrderMessage(params: {
  settings: StoreSettings;
  items: CartItem[];
  customer: CustomerOrderInfo;
  orderCode: string;
}): string {
  const { settings, items, customer, orderCode } = params;
  const priced = computeOrderTotals(items, settings.discount);

  const lines: string[] = [
    settings.greetingText || `Halo ${settings.storeName}, saya ingin memesan layanan berikut:`,
    '',
    `*ID Pesanan:* ${orderCode}`,
    '────────────────────────',
    '*Rincian Pesanan:*',
  ];

  priced.lines.forEach((line, index) => {
    const unitLabel =
      line.finalUnit < line.originalUnit
        ? `~${formatRupiah(line.originalUnit)}~ ${formatRupiah(line.finalUnit)}`
        : formatRupiah(line.finalUnit);
    lines.push(
      `${index + 1}. *${line.product.name}*`,
      `   Qty: ${line.quantity} x ${unitLabel} = ${formatRupiah(line.finalSubtotal)}`
    );
    if (line.note.trim()) {
      lines.push(`   Catatan: ${line.note.trim()}`);
    }
  });

  lines.push('────────────────────────');
  if (priced.discountAmount > 0) {
    lines.push(
      `Subtotal Normal: ${formatRupiah(priced.subtotal)}`,
      `Diskon (${priced.discountLabel || 'Promo'}): -${formatRupiah(priced.discountAmount)}`
    );
  }

  lines.push(
    `*Total Estimasi: ${formatRupiah(priced.total)}*`,
    '',
    '*Data Pemesan:*',
    `• Nama: ${customer.name.trim() || '-'}`,
    `• No. WhatsApp: ${customer.phone.trim() || '-'}`,
    `• Target Selesai: ${customer.deadline.trim() || 'Fleksibel / Konsultasi dulu'}`,
    `• Metode Pembayaran: ${customer.paymentMethod}`
  );

  if (customer.notes.trim()) {
    lines.push(`• Catatan Tambahan: ${customer.notes.trim()}`);
  }

  lines.push('', 'Mohon info ketersediaan jadwal dan langkah selanjutnya. Terima kasih!');
  return lines.join('\n');
}

export function buildSingleProductMessage(params: {
  settings: StoreSettings;
  product: Product;
  quantity: number;
  customerName: string;
  deadline: string;
  note: string;
  orderCode: string;
}): string {
  return buildWhatsAppOrderMessage({
    settings: params.settings,
    items: [{ product: params.product, quantity: params.quantity, note: params.note }],
    customer: {
      name: params.customerName,
      phone: '',
      deadline: params.deadline,
      paymentMethod: 'Transfer Bank',
      notes: '',
    },
    orderCode: params.orderCode,
  });
}

export function buildConsultationMessage(settings: StoreSettings): string {
  return [
    settings.greetingText || `Halo ${settings.storeName}, saya ingin berkonsultasi mengenai layanan Anda.`,
    '',
    'Saya tertarik untuk menanyakan estimasi harga dan jadwal pengerjaan.',
    'Mohon bantuannya ya, terima kasih!',
  ].join('\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const sanitized = sanitizePhone(phone);
  return `https://wa.me/${sanitized}?text=${encodeURIComponent(message)}`;
}

export function triggerWhatsAppLink(url: string): void {
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } catch {
    // Receipt always renders an explicit clickable WhatsApp link as fallback
  }
}

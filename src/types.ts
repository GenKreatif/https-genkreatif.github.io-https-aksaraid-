export type ArtworkVariant =
  | 'editing'
  | 'layout'
  | 'journal'
  | 'slides'
  | 'copywriting'
  | 'infographic'
  | 'cv'
  | 'proposal'
  | 'template';

export interface ProductReview {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  imageUrl?: string;
  createdAt: string;
  approved?: boolean;
}

export interface AdminReviewEntry extends ProductReview {
  productId: string;
  productName: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  unit: string;
  turnaround: string;
  revisions: string;
  shortDescription: string;
  fullDescription: string;
  deliverables: string[];
  artwork: ArtworkVariant;
  imageUrl?: string;
  highlight?: string;
  inStock: boolean;
  discountPercent?: number;
  orderCount?: number;
  reviews?: ProductReview[];
}

export interface StoreDiscount {
  enabled: boolean;
  label: string;
  type: 'percent' | 'fixed';
  value: number;
  note?: string;
}

export interface PortfolioItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  resultNote: string;
  artwork: ArtworkVariant;
  imageUrl?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface EventItem {
  id: string;
  title: string;
  caption: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  ctaLabel?: string;
  ctaUrl?: string;
  active: boolean;
  createdAt: string;
}

export interface LegalDocs {
  terms: string;
  privacy: string;
  refund: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  note: string;
}

export type PaymentMethod = 'Transfer Bank' | 'QRIS' | 'E-Wallet';

export type OrderStatus =
  | 'Dalam Antrian'
  | 'Di-ACC'
  | 'Diproses'
  | 'Selesai'
  | 'Dibatalkan'
  | 'Baru';

export interface CustomerOrderInfo {
  name: string;
  phone: string;
  deadline: string;
  paymentMethod: PaymentMethod;
  notes: string;
}

export interface StoreSettings {
  storeName: string;
  whatsappNumber: string;
  greetingText: string;
  operatingHours: string;
  locationNote: string;
  heroHeadline: string;
  heroSubheadline: string;
  email: string;
  address: string;
  instagram: string;
  tiktok: string;
  requireReviewApproval: boolean;
  discount?: StoreDiscount;
}

export interface SavedOrder {
  code: string;
  createdAt: string;
  items: {
    productId?: string;
    name: string;
    quantity: number;
    unitPrice: number;
    originalUnitPrice?: number;
    subtotal: number;
    note?: string;
  }[];
  subtotal?: number;
  discountLabel?: string;
  discountAmount?: number;
  total: number;
  customerName: string;
  customerPhone?: string;
  deadline?: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  message: string;
  waUrl: string;
  buyerUid?: string;
  buyerEmail?: string;
}

export interface PublicOrderLookup {
  code: string;
  createdAt: string;
  status: OrderStatus;
  customerDisplay: string;
  paymentMethod: PaymentMethod;
  deadline: string;
  subtotal?: number;
  discountLabel?: string;
  discountAmount?: number;
  total: number;
  items: {
    name: string;
    quantity: number;
    subtotal: number;
  }[];
}

export interface StorefrontPayload {
  settings: StoreSettings;
  categories: string[];
  products: Product[];
  portfolio: PortfolioItem[];
  faqs: FaqItem[];
  legal: LegalDocs;
  events?: EventItem[];
}

export interface AuthStatusPayload {
  setupRequired: boolean;
  envOverride: boolean;
  authenticated: boolean;
}

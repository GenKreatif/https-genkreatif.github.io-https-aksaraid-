import type {
  AdminReviewEntry,
  AuthStatusPayload,
  FaqItem,
  LegalDocs,
  OrderStatus,
  PaymentMethod,
  PortfolioItem,
  Product,
  PublicOrderLookup,
  SavedOrder,
  StorefrontPayload,
  StoreSettings,
} from '../types';
import {
  firebaseApi,
  getCachedStorefront,
  isCatalogSeededInFirestore,
  normalizeOrderCode,
  signInAdminWithGoogle,
  signInCustomerWithGoogle,
  signOutAdminGoogle,
  subscribeAdminAuth,
  subscribeAdminOrders,
  subscribeCustomerAuth,
  subscribeMyOrders,
} from './firebaseStore';

export const isFirebaseEnabled = true;
export {
  getCachedStorefront,
  isCatalogSeededInFirestore,
  normalizeOrderCode,
  signInAdminWithGoogle,
  signInCustomerWithGoogle,
  signOutAdminGoogle,
  subscribeAdminAuth,
  subscribeAdminOrders,
  subscribeCustomerAuth,
  subscribeMyOrders,
};

export async function seedInitialCatalogToFirebase(
  source?: StorefrontPayload
): Promise<StorefrontPayload> {
  return firebaseApi.seedInitialCatalogToFirebase(source);
}

export async function fetchStorefront(options?: {
  force?: boolean;
}): Promise<StorefrontPayload> {
  return firebaseApi.fetchStorefront(options);
}

export async function lookupOrderStatus(code: string): Promise<PublicOrderLookup> {
  return firebaseApi.lookupOrderStatus(code);
}

export async function fetchMyOrders(): Promise<SavedOrder[]> {
  return firebaseApi.fetchMyOrders();
}

export async function submitServerOrder(payload: {
  items: { productId: string; quantity: number; note: string }[];
  customerName: string;
  customerPhone: string;
  deadline: string;
  paymentMethod: PaymentMethod;
  notes: string;
}): Promise<SavedOrder> {
  return firebaseApi.submitOrder(payload);
}

export async function fetchAuthStatus(token: string | null): Promise<AuthStatusPayload> {
  return {
    setupRequired: false,
    envOverride: false,
    authenticated: Boolean(token),
  };
}

export async function setupAdminPassword(_password: string): Promise<{ token: string }> {
  const user = await signInAdminWithGoogle();
  return { token: user.uid };
}

export async function loginAdmin(_password: string): Promise<{ token: string }> {
  const user = await signInAdminWithGoogle();
  return { token: user.uid };
}

export async function logoutAdmin(_token: string): Promise<{ ok: boolean }> {
  await signOutAdminGoogle();
  return { ok: true };
}

export async function updateStoreSettings(
  _token: string,
  settings: StoreSettings
): Promise<StorefrontPayload> {
  return firebaseApi.updateStoreSettings(settings);
}

export async function updateContentDocs(
  _token: string,
  payload: { faqs: FaqItem[]; legal: LegalDocs }
): Promise<StorefrontPayload> {
  return firebaseApi.updateContentDocs(payload);
}

export async function createPortfolioItem(
  _token: string,
  item: Omit<PortfolioItem, 'id'>
): Promise<StorefrontPayload> {
  return firebaseApi.createPortfolioItem(item);
}

export async function deletePortfolioItem(
  _token: string,
  id: string
): Promise<StorefrontPayload> {
  return firebaseApi.deletePortfolioItem(id);
}

export async function createCategory(
  _token: string,
  name: string
): Promise<StorefrontPayload> {
  return firebaseApi.createCategory(name);
}

export async function deleteCategory(
  _token: string,
  name: string
): Promise<StorefrontPayload> {
  return firebaseApi.deleteCategory(name);
}

export async function createProduct(
  _token: string,
  product: Omit<Product, 'id'>
): Promise<StorefrontPayload> {
  return firebaseApi.createProduct(product);
}

export async function updateProduct(
  _token: string,
  id: string,
  product: Omit<Product, 'id'>
): Promise<StorefrontPayload> {
  return firebaseApi.updateProduct(id, product);
}

export async function deleteProduct(
  _token: string,
  id: string
): Promise<StorefrontPayload> {
  return firebaseApi.deleteProduct(id);
}

export async function resetCatalog(_token: string): Promise<StorefrontPayload> {
  return firebaseApi.resetCatalog();
}

export async function fetchAdminOrders(
  _token: string
): Promise<{ orders: SavedOrder[] }> {
  return firebaseApi.fetchAdminOrders();
}

export async function updateOrderStatus(
  _token: string,
  code: string,
  status: OrderStatus
): Promise<{ orders: SavedOrder[] }> {
  return firebaseApi.updateOrderStatus(code, status);
}

export async function confirmAllQueuedOrders(
  _token: string
): Promise<{ confirmedCount: number; orders: SavedOrder[] }> {
  return firebaseApi.confirmAllQueuedOrders();
}

export async function exportStoreBackup(_token: string): Promise<Blob> {
  return firebaseApi.exportStoreBackup();
}

export async function importStoreBackup(
  _token: string,
  payload: unknown
): Promise<StorefrontPayload> {
  return firebaseApi.importStoreBackup(payload);
}

export async function recordProductOrderClick(
  productId: string
): Promise<StorefrontPayload> {
  return firebaseApi.recordOrderClick(productId);
}

export async function submitProductReview(
  productId: string,
  payload: {
    authorName: string;
    rating: number;
    comment: string;
    imageUrl?: string;
  }
): Promise<{ store: StorefrontPayload; pendingModeration: boolean }> {
  return firebaseApi.submitProductReview(productId, payload);
}

export async function fetchAdminReviews(
  _token: string
): Promise<{ reviews: AdminReviewEntry[] }> {
  return firebaseApi.fetchAdminReviews();
}

export async function updateReviewApproval(
  _token: string,
  productId: string,
  reviewId: string,
  approved: boolean
): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
  return firebaseApi.updateReviewApproval(productId, reviewId, approved);
}

export async function deleteProductReview(
  _token: string,
  productId: string,
  reviewId: string
): Promise<{ reviews: AdminReviewEntry[]; store: StorefrontPayload }> {
  return firebaseApi.deleteProductReview(productId, reviewId);
}

export async function updateProductImage(
  _token: string,
  productId: string,
  imageUrl: string
): Promise<StorefrontPayload> {
  return firebaseApi.updateProductImage(productId, imageUrl);
}


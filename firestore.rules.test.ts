/**
 * Security rule verification checklist matching security_spec.md Dirty Dozen payloads.
 * Run against the Firebase Emulator Suite when installed locally.
 */
export const DIRTY_DOZEN_CASES = [
  '1. Anonymous GET /orders/AKS-261230-1234 -> PERMISSION_DENIED',
  '2. Anonymous LIST /orders -> PERMISSION_DENIED',
  '3. Anonymous LIST /orderLookups -> PERMISSION_DENIED',
  '4. Unverified admin email spoof writing /products/p1 -> PERMISSION_DENIED',
  '5. Shadow field injection (isAdmin: true) creating /products/p1 or /reviews/r1 -> PERMISSION_DENIED',
  '6. Client-forged createdAt timestamp on /orders or /reviews -> PERMISSION_DENIED',
  '7. Public caller lowering orderCount or modifying price on /products/p1 -> PERMISSION_DENIED',
  '8. Creating /reviews/r1 referencing nonexistent productId -> PERMISSION_DENIED',
  '9. Creating /reviews/r1 with rating 0 or 6 or comment > 1000 chars -> PERMISSION_DENIED',
  '10. Creating /orders with status Selesai -> PERMISSION_DENIED',
  '11. Creating /orderLookups without matching /orders in same batch -> PERMISSION_DENIED',
  '12. Poisoned 1KB document ID or write to /admins/{uid} -> PERMISSION_DENIED',
];

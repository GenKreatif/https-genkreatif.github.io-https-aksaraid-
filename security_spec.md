# AKSARA.ID Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every path not explicitly matched is denied for both read and write.
2. **Admin Verification**: Admin privilege requires `request.auth != null`, `request.auth.token.email_verified == true`, and either the bootstrapped owner email (`agusstnrider@gmail.com`) or existence in `/admins/{uid}`.
3. **PII Isolation (Split Collection)**: Customer phone numbers and notes live strictly in `/orders/{orderCode}` (admin-only reads/lists). Public tracking uses `/orderLookups/{orderCode}` with masked display names and `get`-only access (no public `list` scraping).
4. **Atomicity (`existsAfter`)**: Creating `/orderLookups/{orderCode}` requires `/orders/{orderCode}` to exist in the same atomic batch.
5. **Unbounded Order Volume**: No cap on the number of `/orders` documents, `/reviews` documents, or `orderCount` integer growth (`>= 0`).
6. **Integrity & Immutability**: `createdAt` must equal `request.time` on creation and never change on update; `code` and `productId` are immutable.
7. **Review Referential Integrity**: Every `/reviews/{reviewId}` must reference an existing `/products/{productId}` document.
8. **Shadow-Field Prevention**: Every `create` enforces `hasAll` + `hasOnly`, and every `update` wraps `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.

## 2. Dirty Dozen Attack Payloads (Must Return `PERMISSION_DENIED`)
1. Anonymous `GET /orders/AKS-261230-1234` (PII leak attempt).
2. Anonymous `LIST /orders` (customer phone scraping).
3. Anonymous `LIST /orderLookups` (order enumeration).
4. Unverified admin email spoof (`email == 'agusstnrider@gmail.com'`, `email_verified == false`) writing `/products/p1`.
5. Shadow field injection (`isAdmin: true` or `extra: 'x'`) creating `/products/p1` or `/reviews/r1`.
6. Client-forged `createdAt` timestamp on `/orders/AKS-261230-9999` or `/reviews/r1`.
7. Public caller lowering `orderCount` (`orderCount: 0` when existing is `5`) or altering `price` on `/products/p1`.
8. Creating `/reviews/r1` pointing to a nonexistent `productId: 'does-not-exist'`.
9. Creating `/reviews/r1` with out-of-range rating (`rating: 6` or `rating: 0`) or oversized comment (`> 1000` chars).
10. Creating `/orders/AKS-261230-1234` with pre-completed status (`status: 'Selesai'`).
11. Creating `/orderLookups/AKS-261230-1111` without matching `/orders/AKS-261230-1111` in the same batch.
12. Poisoned 1KB document ID on `/products/{badId}` or writing to `/admins/{uid}`.

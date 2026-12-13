# Phase 6 — Checkout, Cart, Coupons, Payments & Wallet Concurrency Hardening (`CHK-P1-01`, `CHK-P1-02`, `CHK-P2-03`, `CART-P1-01`, `CPN-P1-01`, `PAY-P1-01`, `WAL-P1-01`)

**Status:** COMPLETE (`LINT=0`, `BUILD=0`, `TEST=0`)  
**Finding Register:** [`docs/upgrade/FINDINGS.csv`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/docs/upgrade/FINDINGS.csv)  
**Regression Test Suite:** [`apps/api/src/test/phase-6-checkout-wallet-coupons.test.ts`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/apps/api/src/test/phase-6-checkout-wallet-coupons.test.ts)

---

## 1. Findings Fixed & Proven

Every defect across checkout idempotency, single-use approvals, IST time bounds, mandate merchant restrictions, optimistic cart concurrency, coupon usage caps, Razorpay webhooks/fail-closed behavior, and wallet atomic ledger mutations was reproduced failing first in `phase-6-checkout-wallet-coupons.test.ts`, fixed end-to-end, and verified against the full monorepo suite.

| Finding ID   | Register Status | Root Cause & Fix Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Proving Test(s)                                                                                                     |
| ------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `CHK-P1-01`  | `fixed`         | Implemented `idempotencyKey` deduplication + persistence (`idempotencyKeys`) in `CheckoutService`, added `'CONSUMED'` (`consumedAt`, `consumedOrderId`) to `ApprovalModel`, added `consumeApprovedRecord()` & `releaseConsumedApproval()` in `ApprovalService`, guarded `reject()` against non-`PENDING` records, and added Zod param/body validation on approval routes.                                                                                                                                                                                                                        | `phase-6-checkout-wallet-coupons.test.ts` (`CHK-P1-01`), `checkout.test.ts`                                         |
| `CHK-P1-02`  | `fixed`         | Updated `OrderService.getDailySpendForUser()` (`order.service.ts`) and `CheckoutService` slot calculation (`checkout.service.ts`) to use `getIstDayBounds()` (`Asia/Kolkata`) and include OMS active statuses (`ACCEPTED`, `PREPARING`, `PACKING`, `PACKED`, `OUT_FOR_DELIVERY`, `DELIVERED`, `PAID`, `CONFIRMED`).                                                                                                                                                                                                                                                                              | `phase-6-checkout-wallet-coupons.test.ts` (`CHK-P1-02`), `deliverySlots.test.ts`                                    |
| `CHK-P2-03`  | `fixed`         | Implemented Policy Rule 6 (`mandate.allowedMerchantIds` verification via `ProductModel`) and positive `requiredCapPaise` guard in `PolicyService` (`policy.service.ts`), plus Zod validation on `policy.routes.ts`.                                                                                                                                                                                                                                                                                                                                                                              | `phase-6-checkout-wallet-coupons.test.ts` (`CHK-P2-03`)                                                             |
| `CART-P1-01` | `fixed`         | Replaced read-modify-write `cart.save()` in `CartService` (`cart.service.ts`) across `addItem`, `updateItemQuantity`, `removeItem`, `clearCart`, and `updateDeliveryNote` with optimistic-version `mutateCartAtomically` (`findOneAndUpdate` on `{ _id, version }`, up to 6 retries).                                                                                                                                                                                                                                                                                                            | `phase-6-checkout-wallet-coupons.test.ts` (`CART-P1-01`), `cart.test.ts`, `optimisticCart.test.ts`                  |
| `CPN-P1-01`  | `fixed`         | Added per-user single-use validation in `CouponService.validateCoupon()` & `listShopperCoupons()`, atomic `$expr` `usageLimit` check+increment in `recordRedemption()`, targeted role websocket emits, `requireMerchantScope` + Zod route validation (`coupon.routes.ts`), and coupon redemption reversal on payment verification/webhook failures.                                                                                                                                                                                                                                              | `phase-6-checkout-wallet-coupons.test.ts` (`CPN-P1-01`), `core-functional-upgrades.test.ts`, `couponConfig.test.ts` |
| `PAY-P1-01`  | `fixed`         | Stopped `PaymentService.createGatewayOrder()` from falling back to `order_fallback_*` when `env.isProduction`, gated `test_webhook_signature` with `!env.isProduction && env.NODE_ENV === 'test'`, generated `OrderService.generateDailyTokenNumber()` on webhook capture/verify, and cleared active carts on webhook `payment.captured` / `order.paid`.                                                                                                                                                                                                                                         | `phase-6-checkout-wallet-coupons.test.ts` (`PAY-P1-01`), `payments-and-reversals.test.ts`                           |
| `WAL-P1-01`  | `fixed`         | Hardened `WalletService` with atomic `creditIntentAtomically()` (`findOneAndUpdate` on `CREATED -> PAID`), `creditWebhookTopup()`, atomic `$inc` + conditional balance checks on `debitForOrder`, `refundToWallet`, `evaluateAndCreditCashback`, `reverseCashbackForOrder`, and `adminAdjust`, deterministic refund idempotency keys, IST `dailyTopupLimitPaise` & `getSystemMetrics()` checks, field-whitelisted `updateSettings()`, rawBody preservation on `/api/v1/wallet/webhook/razorpay` (`app.ts`, `wallet.controller.ts`), and CSRF exemption for the signed webhook (`csrf-guard.ts`). | `phase-6-checkout-wallet-coupons.test.ts` (`WAL-P1-01`), `core-functional-upgrades.test.ts`                         |

---

## 2. Files Changed & Added

### Added

- `apps/api/src/test/phase-6-checkout-wallet-coupons.test.ts`
- `docs/upgrade/PHASE-6.md`

### Modified

- `apps/api/src/app.ts`
- `apps/api/src/common/middleware/csrf-guard.ts`
- `apps/api/src/modules/approvals/approval.model.ts`
- `apps/api/src/modules/approvals/approval.service.ts`
- `apps/api/src/modules/approvals/approval.routes.ts`
- `apps/api/src/modules/policy/policy.service.ts`
- `apps/api/src/modules/policy/policy.routes.ts`
- `apps/api/src/modules/orders/order.service.ts`
- `apps/api/src/modules/checkout/checkout.service.ts`
- `apps/api/src/modules/cart/cart.service.ts`
- `apps/api/src/modules/coupons/coupon.service.ts`
- `apps/api/src/modules/coupons/coupon.routes.ts`
- `apps/api/src/modules/payments/payment.service.ts`
- `apps/api/src/modules/wallet/wallet.service.ts`
- `apps/api/src/modules/wallet/wallet.controller.ts`
- `docs/upgrade/FINDINGS.csv`

---

## 3. Migrations & Environment Variables

- **Migrations:** Additive schema fields only (`CONSUMED` status + `consumedAt`/`consumedOrderId` on `approvals`). No destructive changes.
- **New Env Vars:** None introduced.

---

## 4. Verification Results (Post-Final-Edit)

1. **`npm run lint` (`@cartpilot/api` & `@cartpilot/web`):** Exit code `0` (`0` errors).
2. **`npm run build` (`tsc` + `vite build`):** Exit code `0`.
3. **`npm test`:** Exit code `0` (`@cartpilot/api`: `46 passed (46)` files / `317 passed (317)` tests; `@cartpilot/web`: `4 passed (4)` files / `22 passed (22)` tests).

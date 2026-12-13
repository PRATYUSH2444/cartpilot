# Phase 7 — Orders, Field Runner, OMS, Merchant Approval & UI Hardening (`ORD-P1-01`, `ORD-P1-02`, `OMS-P2-01`, `MER-P2-01`, `UI-P2-01`)

**Status:** COMPLETE (`LINT=0`, `BUILD=0`, `TEST=0`)  
**Finding Register:** [`docs/upgrade/FINDINGS.csv`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/docs/upgrade/FINDINGS.csv)  
**Regression Test Suite:** [`apps/api/src/test/phase-7-orders-oms-merchant-ui.test.ts`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/apps/api/src/test/phase-7-orders-oms-merchant-ui.test.ts)

---

## 1. Findings Fixed & Proven

| Finding ID  | Register Status | Root Cause & Fix Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Proving Test(s)                                                                          |
| ----------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `ORD-P1-01` | `fixed`         | Applied `sanitizeOrderForRole(..., role)` across all `/orders/*` controller responses (`acceptOrder`, `rejectOrder`, `updateStatus`, `cancelOrder`, `updateInternalNotes`, `submitReview`, `inspectReturn`, `listUserOrders`) so plaintext `handoverOtp` and `handoverOtpHash` never leak to non-`CUSTOMER` roles. Added Zod ObjectId param validation (`order.schema.ts`, `order.routes.ts`) and incremented `order.version` inside `simulateStep()`.                                                                                                                                                | `phase-7-orders-oms-merchant-ui.test.ts` (`ORD-P1-01`), `checkout.test.ts`               |
| `ORD-P1-02` | `fixed`         | Hardened `/orders/public/field-run/:token*` with format validation (`FieldRunTokenParamSchema`), IP rate limiting (`fieldRunLimiter`), 24h `tokenExpiresAt` enforcement (`410 TOKEN_EXPIRED`) on `MerchantLotModel`, minimal field projection on `getFieldRunByToken()`, atomic single-use `COLLECTED` transition (`409` on replay), pre-pack status guards (`CONFIRMED`/`PAID`/`ACCEPTED`/`PREPARING` only — never regressing `DELIVERED`/`PACKED`), and `FIELD_RUN_LOT_COLLECTED` audit logging (`audit-event.model.ts`).                                                                           | `phase-7-orders-oms-merchant-ui.test.ts` (`ORD-P1-02`)                                   |
| `OMS-P2-01` | `fixed`         | Updated `OmsService.respondToSubstitution()` (`oms.service.ts`) to recalculate `order.pricingSnapshot` (`PricingService.calculate` + store config) on approval, refund savings to wallet idempotently (`sub_refund_<reqId>`) for online/wallet orders, permit `ADMIN` moderation, and broadcast `substitution:decided` to both customer and admin rooms. Escaped regex filters on `pincode`/`rider` (`escapeRegex`), removed `.limit(500)` pagination truncation in `listOmsOrdersPaginated()`, added `Number.isFinite` quantity guards, and wired Zod validation (`oms.schema.ts`, `oms.routes.ts`). | `phase-7-orders-oms-merchant-ui.test.ts` (`OMS-P2-01`), `s4-assistant-workflows.test.ts` |
| `MER-P2-01` | `fixed`         | Added `fssaiNumber` & `gstin` to `MerchantModel` (`merchant.model.ts`) and `MerchantService.updateStore()` (`merchant.service.ts`), blocked activating `PENDING`/`REJECTED` SKUs or silently mutating `name`/`category`/`pricePaise`/`packageSize`/`packageUnit` on `APPROVED` SKUs in `MerchantService.updateProduct()`, and updated `MerchantShopView.tsx`, `MerchantStoreProfileView.tsx`, and `types.ts` to bind and save real `address.state`, `fssaiNumber`, and `gstin` instead of hardcoded values.                                                                                           | `phase-7-orders-oms-merchant-ui.test.ts` (`MER-P2-01`), `merchant.test.ts`               |
| `UI-P2-01`  | `fixed`         | Removed Admin-only `IntegrationsModal` triggers and renders from `ShopperWorkspace.tsx`, `AccountScreen.tsx`, `ConversationDrawer.tsx`, `MerchantWorkspace.tsx`, and `MerchantCommandPalette.tsx`; added `/privacy` and `/terms` public legal routes (`LegalPage.tsx`, `App.tsx`); unified `OmsWorkspace.tsx` dark mode storage to `cartpilot_theme`; replaced remaining `window.confirm`, `window.prompt`, and `window.alert` calls across `ConversationDrawer.tsx`, `MerchantWorkspace.tsx`, `MerchantOrderDetailDrawer.tsx`, `AddressModal.tsx`, and `AccountSecurityPage.tsx`.                    | `apps/web` `eslint` + `tsc && vite build`, `phase-7-orders-oms-merchant-ui.test.ts`      |

---

## 2. Files Changed & Added

### Added

- `apps/api/src/modules/orders/order.schema.ts`
- `apps/api/src/modules/oms/oms.schema.ts`
- `apps/api/src/test/phase-7-orders-oms-merchant-ui.test.ts`
- `apps/web/src/pages/legal/LegalPage.tsx`
- `docs/upgrade/PHASE-7.md`

### Modified

- `apps/api/src/modules/audit/audit-event.model.ts`
- `apps/api/src/modules/orders/merchant-lot.model.ts`
- `apps/api/src/modules/orders/order.routes.ts`
- `apps/api/src/modules/orders/order.controller.ts`
- `apps/api/src/modules/orders/order.service.ts`
- `apps/api/src/modules/oms/oms.routes.ts`
- `apps/api/src/modules/oms/oms.controller.ts`
- `apps/api/src/modules/oms/oms.service.ts`
- `apps/api/src/modules/merchants/merchant.model.ts`
- `apps/api/src/modules/merchants/merchant.service.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/components/merchant/types.ts`
- `apps/web/src/components/merchant/MerchantShopView.tsx`
- `apps/web/src/components/merchant/MerchantStoreProfileView.tsx`
- `apps/web/src/components/merchant/MerchantOrderDetailDrawer.tsx`
- `apps/web/src/components/merchant/MerchantCommandPalette.tsx`
- `apps/web/src/pages/merchant/MerchantWorkspace.tsx`
- `apps/web/src/pages/oms/OmsWorkspace.tsx`
- `apps/web/src/pages/shopper/ShopperWorkspace.tsx`
- `apps/web/src/components/shopper/AccountScreen.tsx`
- `apps/web/src/components/shopper/ConversationDrawer.tsx`
- `apps/web/src/components/shopper/AddressModal.tsx`
- `apps/web/src/pages/auth/AccountSecurityPage.tsx`
- `docs/upgrade/FINDINGS.csv`

---

## 3. Verification Results (Post-Final-Edit)

1. **`npm run lint` (`@cartpilot/api` & `@cartpilot/web`):** Exit code `0` (`0` errors).
2. **`npm run build` (`tsc` + `vite build`):** Exit code `0`.
3. **`npm test`:** Exit code `0` (`@cartpilot/api`: `47 passed (47)` files / `321 passed (321)` tests; `@cartpilot/web`: `4 passed (4)` files / `22 passed (22)` tests).

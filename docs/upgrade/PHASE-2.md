# Phase 2 — DB Integrity, Multi-Store Reservations, Supply & Index Hardening (`DB-P0-01`, `INV-P1-01`, `SUP-P1-01`, `DB-P2-02`)

**Status:** COMPLETE (`LINT=0`, `BUILD=0`, `TEST=0`)  
**Finding Register:** [`docs/upgrade/FINDINGS.csv`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/docs/upgrade/FINDINGS.csv)  
**Regression Test Suite:** [`apps/api/src/test/phase-2-db-inventory-supply.test.ts`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/apps/api/src/test/phase-2-db-inventory-supply.test.ts)

---

## 1. Findings Fixed & Proven

Each finding below was reproduced with a failing test first, fixed end-to-end across schemas, services, and migrations, and verified against the full monorepo lint, build, and test suite.

| Finding ID  | Register Status | Root Cause & Fix Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Proving Test(s)                                                                                                                                                  |
| ----------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB-P0-01`  | `fixed`         | Removed unconditional `expiresAt` (`expireAfterSeconds: 0`) TTL index from `StockReservationSchema` (`stock-reservation.model.ts`) that auto-deleted `ACTIVE` and `CONSUMED` reservations. Added a safe partial TTL index on `updatedAt` (`expireAfterSeconds: 30 * 24 * 60 * 60`) restricted to `status: { $in: ['EXPIRED', 'RELEASED'] }`, paired with the existing cleanup migration to drop the legacy index.                                                                                                                                                                                                                                                                                                                                               | `phase-2-db-inventory-supply.test.ts` (`DB-P0-01`), `phase-08-acceptance-concurrency.test.ts`                                                                    |
| `INV-P1-01` | `fixed`         | `InventoryService.reserveStock()` (`inventory.service.ts`) now validates and reserves atomically against per-store `InventoryItemModel` `(onHand - reserved >= quantity)` via `$expr: { $gte: [{ $subtract: ['$onHand', '$reserved'] }, item.quantity] }` and calls `syncProductAggregateStock`, eliminating cross-store oversells. Updated `seed.ts` Step 8 to seed baseline `InventoryItemModel`, store-unique `InventoryBatchModel`, and `InventoryLedgerModel` records across all three active Dark Stores (`store_ncr_01`, `store_blr_01`, `store_patna_01`) and keep `ProductModel.availableStock` synced to the live aggregate.                                                                                                                          | `phase-2-db-inventory-supply.test.ts` (`INV-P1-01`), `phase-08-acceptance-concurrency.test.ts`, `phase-04-checkout-saga-returns.test.ts`, `phase-05-oms.test.ts` |
| `SUP-P1-01` | `fixed`         | Hardened `SupplyService` (`supply.service.ts`): `createShipment()` ignores client-supplied `supplyPricePaise` overrides and enforces `product.approvalStatus === 'APPROVED'`; `updateOrSendShipment()` enforces approved supplier + approved products; `receiveShipmentGrn()` rejects float/invalid GRN quantities, executes shipment transitions atomically, and wraps GRN creation/inventory receipt/merchant crediting in `withMongoTransaction` (`common/db/transaction.ts`, with session propagation in `inventory.service.ts`).                                                                                                                                                                                                                           | `phase-2-db-inventory-supply.test.ts` (`SUP-P1-01`), `phase-03-supply-inventory.test.ts`                                                                         |
| `DB-P2-02`  | `fixed`         | Added unique/partial/compound schema indexes across `UserModel` (`phone` sparse unique + empty-phone normalization hook), `AddressModel` (`userId + isDefault` partial unique where `isDefault: true`), `PaymentModel` (`gatewayPaymentId` unique sparse), `OutboxEventModel` (`roomType + roomKey + createdAt`), `OrderModel` (`storeId + tokenNumber`), `WalletTopupIntentModel` (safe partial TTL + unique idempotency), `OtpVerificationModel`, and `InventoryLedgerModel`. Replaced `OrderService.generateDailyTokenNumber()` `countDocuments` race (`order.service.ts`) with an atomic `DailyTokenCounter` (`counters` collection) keyed by IST day + `storeId`, and replaced the N+1 inventory query loop in `getStoreInventory` with bulk `insertMany`. | `phase-2-db-inventory-supply.test.ts` (`DB-P2-02`)                                                                                                               |

---

## 2. Files Changed & Added

### Added

- `apps/api/src/common/db/transaction.ts` (`withMongoTransaction` replica-set / standalone-safe wrapper)
- `apps/api/src/scripts/migrations/phase-02-indexes-and-ttl.ts` (`runPhase2IndexMigration` idempotent migration)
- `apps/api/src/test/phase-2-db-inventory-supply.test.ts`
- `docs/upgrade/PHASE-2.md`

### Modified

- `apps/api/package.json` (added `"migrate:phase2"` script)
- `apps/api/src/modules/inventory/stock-reservation.model.ts`
- `apps/api/src/modules/inventory/inventory-ledger.model.ts`
- `apps/api/src/modules/inventory/inventory.service.ts`
- `apps/api/src/modules/supply/supply.service.ts`
- `apps/api/src/modules/orders/order.model.ts`
- `apps/api/src/modules/orders/order.service.ts`
- `apps/api/src/modules/users/user.model.ts`
- `apps/api/src/modules/users/address.model.ts`
- `apps/api/src/modules/payments/payment.model.ts`
- `apps/api/src/modules/realtime/outbox.model.ts`
- `apps/api/src/modules/wallet/wallet-topup-intent.model.ts`
- `apps/api/src/modules/auth/otp.model.ts`
- `apps/api/src/database/seed.ts`
- `apps/api/src/modules/cart/cart.test.ts`
- `apps/api/src/test/phase-08-acceptance-concurrency.test.ts`
- `docs/upgrade/FINDINGS.csv`

---

## 3. Migrations & Environment Variables

- **Idempotent Migration Script:** Run `npm run migrate:phase2 --workspace=apps/api` before/during deployment to drop legacy unconditional TTL indexes (`StockReservationModel.expiresAt_1`, `WalletTopupIntentModel.expiresAt_1`), deduplicate conflicting `Address.isDefault` / empty `User.phone` rows if any, and sync the Phase 2 compound/partial unique indexes. Verified safe across repeated executions in `phase-2-db-inventory-supply.test.ts`.
- **New Env Vars:** None introduced in Phase 2 (`MONGODB_URI` replica-set deployments automatically activate multi-document transactions in `withMongoTransaction`).

---

## 4. Verification Results (Post-Final-Edit)

1. **`npm run lint`:** `0` errors across `@cartpilot/api` and `@cartpilot/web` (`LINT=0`).
2. **`npm run build`:** `@cartpilot/api` (`tsc`) and `@cartpilot/web` (`tsc && vite build`) built cleanly (`BUILD=0`).
3. **`npm test`:**
   - `@cartpilot/api`: `43 passed (43)` test files, `302 passed (302)` tests (`0` failed, `0` skipped).
   - `@cartpilot/web`: `4 passed (4)` test files, `22 passed (22)` tests (`0` failed, `0` skipped).

---

## 5. Remaining Risks & Next Phase

- **Open Decision (`TG-01`):** Empty `apps/api/src/modules/telegram` directory decision still pending.
- **Phase 3 Scope (next):** `LOC-01`, `LOC-02`, `LOC-03`, `LOC-04` — Location, serviceability, store assignment integrity, and dark-store routing fixes across backend and frontend.

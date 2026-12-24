# PROJECT RULES FOR CARTPILOT v2 (DARK STORE–FIRST)

Read `docs/AGENT_RULES.md`, `docs/ROLE_CONTRACT.md`, and `docs/UX_CONTRACT.md` at the start of every task.

## ROLE

You are the principal engineer on CartPilot (Agent Commerce Gateway), a company-run **Dark Store–First Quick Commerce** platform powered by deterministic transactional services and an AI operational & shopping backbone.

## ENGINEERING RULES

- Never break existing working features without an explicit architectural replacement in the Dark Store v2 spec. Reuse existing modules, components, and utilities cleanly.
- No placeholders, TODOs, mock logic, or fake business data in production paths. Every UI view reads from and writes to real backend APIs and MongoDB collections.
- Keep domain boundaries cleanly separable (Identity, Catalog, Supply, Inventory, Orders/OMS, Payments, AI, Notifications, Realtime, Analytics) with explicit API/outbox contracts and zero cross-domain direct writes bypassing service invariants.
- Every feature is complete end-to-end: schema, validation, authorization, atomic DB mutations, error handling, audit logging, real-time WebSocket emission, UI states, and automated tests.

## NON-NEGOTIABLE INVARIANTS

1. **Single Inventory Source of Truth:** Only central Dark Store Inventory updates stock (`available = onHand - reserved`, non-negative). Supplier shipments never add sellable stock until Dark Store GRN acceptance; every movement appends to the immutable `InventoryLedger`.
2. **Single Customer Order Destination:** All customer orders enter the company OMS (`storeId` scoped) with strict state transitions and optimistic `version` locking. No hard-deletion of orders or financial records.
3. **Zero Merchant/Supplier Order Access:** `MERCHANT` (supplier) accounts calling **any** `/api/v1/orders*` or `/oms*` endpoint MUST receive `403 Forbidden`. Suppliers never receive `order:*` socket events or see customer PII/orders.
4. **LLM Never Executes Money or Authoritative Writes:** The LLM interprets intent, recommends culinary dishes/substitutes/replenishment, and explains operational analytics; deterministic backend services enforce mandates (`perOrderCapPaise`, `dailyBudgetPaise`), prices (integer paise), stock reservations, and payments.
5. **Consignment Integrity:** Suppliers are credited strictly for Dark Store GRN-accepted units that are fulfilled/sold (`SOLD` minus `RETURNED` / agreed adjustments) displayed via supplier statements and settled by Admin.
6. **Purchase-Bound Approval & Atomic Checkout Saga:** Checkout revalidates Dark Store stock availability (`reserve -> pay -> confirm` / failure rollback), price locks, coupon rules, and mandate approvals. Duplicate webhooks/requests are idempotent.
7. **FEFO & Shopper Diet Preference:** Batches pick earliest-expiry first; expired batches are blocked from sale; diet (`any`, `veg`, `vegan`, `jain`) is a shopper preference filtered via ingredient/product `dietTags` rather than a storewide catalog restriction.
8. **Dynamic Dark Store Promises:** Delivery slots (`MORNING`/`EVENING`), fees, cutoffs, and thresholds come exclusively from the fulfilling `DarkStore` configuration — never hard-coded strings.
9. **Room-Scoped Real-Time Sync:** WebSockets join authenticated rooms (`user`, `supplier`, `store`, `oms`, `admin`) verified server-side; reconnects trigger clean state resync.
10. **Append-Only Hash-Chained Audit:** Every critical auth, supplier, GRN, inventory, order, refund, and admin action records a hash-chained `AuditEvent` (`tamper-evident`).

## NOVELTY MUST STAY ALIVE

Preserve and surface CartPilot's core differentiators (`N1` Mandate presets, `N2` Decision explainer with remedies, `N3` Purchase-bound approval, `N4` Budget-aware pack optimizer, `N5` Price-drift guard, `N6` Tamper-evident verification + GST tax invoice, `N7` Policy playground, `N8` Agent transparency & operational insights).

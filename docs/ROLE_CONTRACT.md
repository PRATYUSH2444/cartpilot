# ROLE & AUTHENTICATION BEHAVIOR CONTRACT FOR CARTPILOT v2 (DARK STORE–FIRST)

Save this as `docs/ROLE_CONTRACT.md`. Every phase must obey it.

## OPERATING MODEL

CartPilot is a **company-run Dark Store–First Quick Commerce** platform:

- The **Company** owns Dark Stores, sellable inventory, catalog pricing, checkout, packing, dispatch, and last-mile delivery.
- **Suppliers** (`MERCHANT` role in identity storage, operating strictly as Inventory Suppliers) register with the company, propose catalog products, send stock shipments to designated Dark Stores, and view aggregate stock totals & consignment statements.
- **No merchant order access:** Suppliers **never** view customer orders, customer PII, delivery routes, picking/packing tasks, or other suppliers' inventory.

---

## ROLES & SURFACES

- **Customer (`CUSTOMER`)**: signs up publicly, lands on `/shopper`. Can chat, browse, manage server cart, set mandates, pay, track own orders, cancel pre-dispatch, review delivered orders, and manage addresses/wishlist/support tickets. Cannot access supplier, OMS, or admin routes.
- **Supplier Owner (`MERCHANT`, `isStaff: false`)**: applies through the public Supplier Onboarding form (`/become-merchant`), lands on `/supplier` (`/merchant` redirects/aliases cleanly to `/supplier`). Cannot access `/shopper` as a dual-role storefront or any customer order route.
- **Supplier Staff (`MERCHANT`, `isStaff: true`)**: created only by owner invitation (single-use 7-day token), lands on `/supplier` with limited screens (`products.edit`, `stock.adjust`, `pricing.edit`, `settings.edit` — never order access).
- **Order Management System (`ADMIN` / Company Operations)**: lands on the dedicated Order Portal `/oms` (extensible to `PACKER` and `RIDER` roles in future iterations). Never shown on public login.
- **Master Admin (`ADMIN`)**: seeded/CLI-only with forced password change & MFA; lands on `/admin` Control Centre and shares `/oms` sign-in access.
- **Delivery Runner (`/field/run/:token`)**: token-gated company dispatch handover screen; receives zero supplier/customer portal sessions.

---

## SUPPLIER (FORMERLY MERCHANT)

- **Application form:** company/supplier name, owner name, email, password, phone, dispatch warehouse address, and optional vegetarian certification (`dietTags` declared per SKU). Creates user + supplier record in `PENDING` state.
- **Pending / Rejected / Suspended:** cannot send shipments or supply live products until approved by Admin. Suspended suppliers become read-only with a banner and pending shipments are halted.
- **What Suppliers CAN do:**
  - Propose products for Admin approval (name, brand, category, unit, images, supply price, shelf life).
  - Submit and manage inbound stock shipments (`DRAFT -> SENT -> RECEIVED -> ACCEPTED | PARTIALLY_ACCEPTED | REJECTED`) to designated Dark Stores until receiving starts.
  - View own aggregate per-SKU stock totals across dark stores (`sent`, `accepted`, `rejected`, `sold`, `damaged/expired`, `returned`, `onHand`) without any order IDs or customer details.
  - View display-only Consignment Statement (`accepted units sold - returns`); payouts are recorded by Admin.
  - Receive stock/expiry/GRN/statement notifications and submit Support tickets.
- **What Suppliers CANNOT do:**
  - Call **any** `/api/v1/orders*` or `/oms*` endpoint — server **must** return `403 Forbidden`.
  - Receive any `order:*` WebSocket events.
  - Directly alter sellable `onHand` stock or bypass Dark Store GRN receiving.
  - See customer names, phones, addresses, delivery slots, or other suppliers' catalog/stock.

---

## ADMIN & COMPANY ORDER PORTAL (`/admin` & `/oms`)

- Created only by seed or CLI using environment variables, with forced password change at first login and TOTP/email MFA enforcement. Additional admins require password re-entry and audit logging.
- **Permissions:**
  - View and operate `/oms` live order queue (`PLACED -> CONFIRMED -> PICKING -> PACKED -> OUT_FOR_DELIVERY -> DELIVERED` + side states with optimistic `version` locking).
  - Manage Dark Stores, serviceable PIN codes, categories, product approvals, retail pricing (MRP, selling price, offers), GRN receiving, manual inventory adjustments (with mandatory reason), supplier approvals, consignment payouts, policy defaults, integrations, support tickets, and audit verification.
  - **Cannot:** impersonate users, edit or delete append-only audit/stock ledger records, or perform unrestricted order hard-deletion.

---

## SESSIONS, PASSWORDS, ROUTING & AUDIT

- Access token in memory (~15m); refresh token via `httpOnly` cross-origin-compatible cookie + `x-refresh-token` fallback with rotation and reuse detection.
- Separate `/admin/login` gate for Master Admin; wrong-role routes redirect or show AccessDenied; 401 returns cleanly after re-auth.
- Every auth, role change, approval, suspension, GRN receipt, ledger entry, order transition, cancellation, and refund emits a hash-chained `AuditEvent`.

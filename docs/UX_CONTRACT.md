# UX & PRODUCT BEHAVIOR CONTRACT FOR CARTPILOT v2 (DARK STORE–FIRST)

Save this as `docs/UX_CONTRACT.md`. Every phase obeys it.

## PRODUCT IDEA

CartPilot is a **company-run Dark Store–First Quick Commerce platform** with an AI operational backbone:

- **Customers** shop from the nearest serviceable company Dark Store via one continuous chat + integrated sheets/modals (`/shopper`).
- **Suppliers** submit product proposals and stock shipments to Dark Stores (`/supplier`, `/merchant` alias) without seeing customer orders or PII.
- **Company Order Operations (`/oms`)** is a dedicated live Order Management Portal receiving every order, driving picking/packing, pre-pack substitutions, manual phone orders, dispatch, and returns.
- **Admin Control Centre (`/admin`)** governs Dark Stores, catalog/pricing approvals, GRN receiving, central inventory ledger, supplier settlements, support, and AI operational intelligence.

---

## ONE SOURCE OF TRUTH

- **Inventory:** Central `InventoryItem` + `InventoryBatch` (FEFO) + append-only `InventoryLedger` scoped by `(storeId, productId)`. `available = onHand - reserved`. No negative stock; only Dark Store GRN acceptance adds sellable `onHand`.
- **Cart:** Server `CartModel` (`version` lock) is the sole cart across chat cards, browse tiles, desktop side panel, cart sheet, and checkout.
- **OrderLine:** Uniform typed line (`variantId`, `productId`, `name`, `packLabel`, `unitPricePaise`, `quantity`, `isOptional`, `imageUrl`, `binLocation`, `batchNumber`) shared across cart, checkout snapshot, order, and OMS picking/packing slips.
- **Delivery Promise & Pricing:** Delivery slots (Morning / Evening configured per Dark Store), cutoffs, delivery fees, free-delivery thresholds, and minimum order values come **exclusively** from the active Dark Store / serviceability config — never hard-coded strings.
- **Privacy Guarantee:** Customer checkout cards, invoices (`TAX INVOICE`), and order views reflect the fulfilling **CartPilot Dark Store** entity and never leak supplier/merchant store identities or expose customer data to suppliers.

---

## PORTAL SURFACES & LAYOUTS

1. **Shopper App (`/shopper`):** Responsive Mobile (360–640px single-column + bottom tabs), Tablet (641–1023px nav rail + drawer), Desktop (1024px+ sidebar + chat + live cart summary panel; checkout details/address/slots/payment in Checkout modal).
2. **Supplier Portal (`/supplier`, `/merchant` redirects/aliases cleanly):** Onboarding status, My Products (proposals + Admin-approved selling price), Send Stock (shipments to Dark Store), Shipment Status (GRN accepted/rejected breakdown), My Stock (sent/accepted/rejected/sold/damaged/returned/on-hand totals — zero order/customer data), Consignment Statement, and Restock/Expiry Alerts.
3. **Order Portal (`/oms`):** Separate company operations interface with live order badge + chime alert, filter tabs by state, order age timers, manual phone order creation (COD/payment link), optimistic version-guarded transitions, picking list with bin locations & FEFO batch numbers, packing slip, pre-pack substitutions requiring shopper approval, rider dispatch/OTP handover, and return inspection.
4. **Admin Control Centre (`/admin`):** Business KPIs, Dark Stores & Service Areas CRUD, Product & Pricing Approvals, Supplier Governance & Payout Recording, GRN Receiving Queue, Stock Adjustments & Ledger, Shared Read/Control OMS Sync, Support Desk, AI Operations Assistant, and Tamper-Evident Audit Verifier.

---

## PERSISTENCE, DESIGN & ACCESSIBILITY

- All state (orders, inventory ledger, GRNs, shipments, carts, chats, mandates, notifications, audit logs) survives page reloads and restarts.
- Sentence case, high-contrast dark/light theme, Bricolage Grotesque headings/amounts + Instrument Sans body, monospace strictly for IDs/hashes/codes, WCAG 2.2 AA keyboard/focus/contrast (`>= 4.5:1`), 44px touch targets, honest test-mode badges where applicable.

# Phase 3 — Location, Serviceability, Waitlist & Multi-Store Routing (`LOC-01` .. `LOC-04`)

**Status:** COMPLETE (`LINT=0`, `BUILD=0`, `TEST=0`)  
**Finding Register:** [`docs/upgrade/FINDINGS.csv`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/docs/upgrade/FINDINGS.csv)  
**Regression Test Suite:** [`apps/api/src/test/phase-3-location-serviceability.test.ts`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/apps/api/src/test/phase-3-location-serviceability.test.ts)

---

## 1. Findings Fixed & Proven

Each location/serviceability defect was reproduced with a failing test first, fixed end-to-end across routes, services, email/notification adapters, WebSockets, and React UI components, and verified against the full monorepo lint, build, and test suite.

| Finding ID | Register Status | Root Cause & Fix Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Proving Test(s)                                                                               |
| ---------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `LOC-01`   | `fixed`         | Added Zod body/params schemas (`validateBody`, `validateParams` with PIN and ObjectId checks), `locationRateLimiter` (`60` req/min/IP) on public location endpoints, and `authenticateOptional` on `/resolve` and `/waitlist` in `location.routes.ts`. Added `escapeRegex()` in `LocationService.listServiceAreas()` (`location.service.ts`) to prevent ReDoS/regex `SyntaxError`, replaced raw `Error` throws with `BadRequestError`/`NotFoundError`, and updated `AddressService.updateAddress()` (`address.service.ts`) to re-check serviceability dynamically via `MapsService.checkServiceability()` instead of the static `BLOCKED_OR_REMOTE_PINCODES` list.                                                              | `phase-3-location-serviceability.test.ts` (`LOC-01`), `location-serviceability.test.ts`       |
| `LOC-02`   | `fixed`         | Removed the fail-open fallback (`isServiceable: true`) from `MapsService.checkServiceability()` (`maps.service.ts`) so lookup failures fail closed (`isServiceable: false`, `estimatedMinutes: 0`). Updated `LocationService.checkServiceabilityInternal()` (`location.service.ts`) to evaluate all active `StoreModel` hubs, select the **nearest** active Dark Store within `serviceRadiusKm` rather than stopping on array order, resolve `StoreModel.serviceablePincodes` alongside `ServiceAreaModel`, and fall back cleanly to city-matched active Dark Stores when `ServiceArea.storeId` is unset.                                                                                                                       | `phase-3-location-serviceability.test.ts` (`LOC-02`), `location-serviceability.test.ts`       |
| `LOC-03`   | `fixed`         | Implemented real dispatch inside `LocationService.notifyWaitlistSubscribers()` (`location.service.ts`): added HTML-escaped `sendAreaLaunchNotificationEmail` (`ResendEmailAdapter`, `ConsoleEmailAdapter`, `IEmailAdapter` in `email-adapter.ts`) and persisted `notificationService.emitInAppNotification` (`category: 'STORE'`, `tag: 'AREA_LAUNCHED'`) alerts for logged-in waitlist subscribers. Broadcast public non-PII `location.serviceability.changed` events via `realtimeService.emitToAll` (alongside admin payloads to `emitToAdmins`) on create/update/delete/bulk/launch and wired `LocationContext.tsx` + `LocationService.ts` to pass optional auth tokens and handle live launch/pause/delete events cleanly. | `phase-3-location-serviceability.test.ts` (`LOC-03`), `location-serviceability.test.ts`       |
| `LOC-04`   | `fixed`         | Replaced undefined CSS custom properties (`--bg-main`, `--card-bg`, `--card-border`, `--fg-main`, `--bg-sec`, `--border`) in `ComingSoonScreen.tsx` and `AdminServiceAreasView.tsx` with canonical CartPilot theme tokens (`bg-bg`, `bg-surface`, `bg-surface-2`, `text-ink`, `text-mut`, `border-line`). Replaced native `window.confirm` in `AdminServiceAreasView.tsx` with an accessible `ModalPortal` delete dialog (`useScrollLock`), added API error banner feedback, and added `storeId` assignment visibility/input.                                                                                                                                                                                                   | `ComingSoonScreen.tsx`, `AdminServiceAreasView.tsx`, `@cartpilot/web` `eslint` + `vite build` |

---

## 2. Files Changed & Added

### Added

- `apps/api/src/test/phase-3-location-serviceability.test.ts`
- `docs/upgrade/PHASE-3.md`

### Modified

- `apps/api/src/common/middleware/rate-limiter.ts`
- `apps/api/src/integrations/email/email-adapter.ts`
- `apps/api/src/modules/location/location.routes.ts`
- `apps/api/src/modules/location/location.service.ts`
- `apps/api/src/modules/location/maps.service.ts`
- `apps/api/src/modules/users/address.service.ts`
- `apps/web/src/services/LocationService.ts`
- `apps/web/src/context/LocationContext.tsx`
- `apps/web/src/components/shopper/ComingSoonScreen.tsx`
- `apps/web/src/components/admin/AdminServiceAreasView.tsx`
- `docs/upgrade/FINDINGS.csv`

---

## 3. Migrations & Environment Variables

- **Migrations:** None needed in Phase 3 (uses existing `service_areas`, `stores`, `area_waitlist`, and `notifications` collections).
- **New Env Vars:** None added.

---

## 4. Verification Results (Post-Final-Edit)

1. **`npm run lint`:** `0` errors across `@cartpilot/api` and `@cartpilot/web` (`LINT=0`).
2. **`npm run build`:** `@cartpilot/api` (`tsc`) and `@cartpilot/web` (`tsc && vite build`) succeeded cleanly (`BUILD=0`).
3. **`npm test`:**
   - `@cartpilot/api`: `44 passed (44)` test files, `305 passed (305)` tests (`0` failed, `0` skipped).
   - `@cartpilot/web`: `4 passed (4)` test files, `22 passed (22)` tests (`0` failed, `0` skipped).

---

## 5. Remaining Risks & Next Phase

- **Open Decision (`TG-01`):** Empty `apps/api/src/modules/telegram` directory disposition remains pending.
- **Phase 4 / 5 Scope (next):** AI Shopping Agent & Recipe Planner Overhaul (`AI-P0-01`, `AI-P0-02`, `AI-P1-03` .. `AI-P1-09` — fixing `ChatRouterService` starvation of `AgentService.runTurn()`, `ChatService.sendMessage()` chronological history window, `CartCard`/`OrderCard` wiring in `AIShopScreen.tsx`, `compactToolResult` `productId` retention, `IngredientIntelligence` queries/kg-g normalization/regex safety, and `RecipePlannerService` fallback cache poisoning).

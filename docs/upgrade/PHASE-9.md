# Phase 9 — Reliability, Distributed Locking, Multi-Instance Outbox, E2E Accessibility & Ops Sync

**Status:** Complete & Verified  
**Verification:**

- `npm run lint`: `0` errors across `@cartpilot/api` and `@cartpilot/web` (`LINT=0`)
- `npm run build`: `0` errors across `@cartpilot/api` and `@cartpilot/web` (`BUILD=0`)
- `npm test`: `@cartpilot/api` `49` files / `327` tests passed; `@cartpilot/web` `4` files / `22` tests passed (`TEST=0`)
- `npm run test:e2e --workspace=@cartpilot/web`: `18` passed (`0` failed, `0` skipped) across Chromium viewports (`360x640`, `390x844`, `768x1024`, `1024x768`, `1280x800`, `1920x1080`), WCAG 2.1 AA `axe-core` accessibility scans, persistence across reload, and vernacular search

## Findings Addressed

| Finding ID  | Scope                                                                                      | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `REL-P2-01` | Distributed rate limiting & SMS cooldown/idempotency                                       | Upgraded `apps/api/src/common/middleware/rate-limiter.ts` with atomic MongoDB TTL windows (`RateLimitEntryModel`) across horizontal replicas plus a bounded (`MAX_MEMORY_ENTRIES = 5000`) expired-entry-pruned in-memory fallback. Upgraded `apps/api/src/modules/sms/twilio-sms.service.ts` with MongoDB TTL persistence (`SmsDispatchWindowModel`, `SmsWebhookEventModel`) and bounded (`MAX_CACHE_ENTRIES = 2000`) fallback maps for anti-pumping SMS cooldowns and Clerk webhook deduplication.                                                                                                                                                                                                                          |
| `OPS-P1-01` | Distributed cron lease locking, cross-instance Outbox relay, shutdown & deploy config sync | Added atomic MongoDB lease lock helper in `apps/api/src/common/db/distributed-lock.ts` and guarded `InventoryService.sweepExpiredReservations()` in `apps/api/src/server.ts` so only one replica holds the active sweeper lease; wired `realtimeService.shutdown()` and `releaseDistributedLock(...)` into graceful shutdown; added `originInstanceId` and cross-instance `relayRemoteOutboxEvents()` polling (active only when WebSockets are connected, strictly respecting room isolation) in `outbox.model.ts` & `websocket.service.ts`; synced `TWILIO_VERIFY_SERVICE_SID` into `render.yaml`.                                                                                                                          |
| `CI-P2-01`  | Live Playwright E2E + responsive/WCAG runtime hardening & CI pipeline                      | Updated `apps/web/playwright.config.ts` (`127.0.0.1` loopback binding, `USE_IN_MEMORY_DB=true`, `AI_PROVIDER=mock`), `apps/web/vite.config.ts` (`127.0.0.1:5000` dev proxy), and `apps/web/e2e/helpers/auth.ts` (deterministic Splash/WelcomeSheet/GuidedTour handling). Resolved live browser bugs uncovered during execution: fixed `1024px` tablet-landscape header button overlap (`header-home-btn` intercepting `header-chat-btn`) in `DesktopHeader.tsx` and fixed WCAG 2.1 AA serious/critical contrast & labeling violations across `index.css` (`--mut: #5C5E67`), `DesktopHeader.tsx`, `HomeScreen.tsx`, `ProductSheet.tsx`, and `RulesSheet.tsx`. Wired Chromium Playwright E2E into `.github/workflows/ci.yml`. |
| `TG-01`     | Unused empty module directory                                                              | Verified zero references and removed the empty `apps/api/src/modules/telegram` directory.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Files Created / Modified

- `apps/api/src/common/db/distributed-lock.ts` (New)
- `apps/api/src/test/phase-9-reliability-ops.test.ts` (New)
- `apps/api/src/common/middleware/rate-limiter.ts`
- `apps/api/src/modules/sms/twilio-sms.service.ts`
- `apps/api/src/modules/realtime/outbox.model.ts`
- `apps/api/src/modules/realtime/websocket.service.ts`
- `apps/api/src/server.ts`
- `render.yaml`
- `.github/workflows/ci.yml`
- `apps/web/playwright.config.ts`
- `apps/web/vite.config.ts`
- `apps/web/e2e/helpers/auth.ts`
- `apps/web/src/index.css`
- `apps/web/src/components/shopper/DesktopHeader.tsx`
- `apps/web/src/components/shopper/HomeScreen.tsx`
- `apps/web/src/components/shopper/ProductSheet.tsx`
- `apps/web/src/components/shopper/RulesSheet.tsx`
- `apps/api/src/modules/telegram` (Removed empty directory)
- `docs/upgrade/FINDINGS.csv`
- `docs/upgrade/PHASE-9.md`

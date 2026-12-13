# Phase 8 — Real-Time WebSockets, Outbox Replay & Endpoint/SSRF Security

**Status:** Complete & Verified  
**Verification:** `npm run lint` (`0` errors), `npm run build` (`0` errors), `npm test` (`@cartpilot/api`: 48 files / 324 tests passed; `@cartpilot/web`: 4 files / 22 tests passed) — `LINT=0 BUILD=0 TEST=0`

## Findings Addressed

| Finding ID  | Scope                                                                                                | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RT-P1-01`  | WebSocket origin, revocation, pre-MFA, and supplier isolation                                        | Enforced allowed-origin validation during HTTP `upgrade`; verified JWT + Clerk JWKS asynchronously against DB (`isActive`, `isSuspended`, `tokenVersion`, and `isMfaVerified` for `ADMIN`) before `wss.handleUpgrade(...)`, returning deterministic `4001`/`4003` close frames and binding users to isolated role rooms. Suppliers never join customer order channels.                                                                                                             |
| `RT-P1-02`  | WebSocket payload limits, heartbeats, Vite proxy, and cleanup                                        | Added `maxPayload: 64 * 1024`, `ws.on('error')` guard, expired-token client eviction during heartbeats, `shutdown()` lifecycle cleanup, `emitOrderCreated(...)` across `checkout.service.ts` and `oms.service.ts`, normalized `OmsWorkspace.tsx` WS consumer (`msg.data \|\| msg.payload`), and added `/ws` `ws: true` proxy in `apps/web/vite.config.ts`.                                                                                                                         |
| `RT-P2-03`  | Admin SSE authentication without JWT in query string                                                 | Upgraded `AdminWorkspace.tsx` audit SSE stream to authenticated `fetch()` streaming with `Authorization: Bearer ...` and `AbortController`, and restricted backend `req.query.token` acceptance strictly to `/audit/stream`.                                                                                                                                                                                                                                                       |
| `RT-P2-04`  | Outbox replay & OTP redaction on reconnect                                                           | Persisted sanitized `opsPayload` (stripping `handoverOtp`) in Outbox for Admin/OMS replay without leaking customer delivery OTPs on `lastEventTs` reconnect.                                                                                                                                                                                                                                                                                                                       |
| `SEC-P1-xx` | Public debug endpoints, query-string JWTs, Clerk auto-link, Webhook SSRF                             | Gated `/health/ai-models` and `/health/ai-test` behind `authenticate` + `requireRole('ADMIN')` (sanitized prod errors); restricted `/audit/verify` to `ADMIN` with streaming `.cursor()` verification; restricted Clerk email auto-link to `email_verified === true && role === 'CUSTOMER'`; enforced `isMfaVerified = false` on Clerk `ADMIN` tokens; added `assertSafePublicUrl()` SSRF blocker in `http-client.ts` and `system.service.ts`.                                     |
| `SEC-P2-xx` | Encrypted DB integration secrets, HTML escaping, log redaction, phone uniqueness, support validation | Encrypted integration secrets with AES-256-GCM (`enc:v1:...`) in `system.service.ts`; escaped HTML in `testEmailIntegration` and `HttpsEmailService` templates; redacted reset/invite/verification tokens in `ConsoleEmailAdapter` production logs; added Zod `CreateSupportTicketSchema` on `POST /support`; enforced phone uniqueness + `isPhoneVerified = false` reset on phone change in `user.service.ts` and removed duplicate field index definition on `UserSchema.phone`. |

## Files Created / Modified

- `apps/api/src/test/phase-8-realtime-and-security.test.ts` (New)
- `apps/api/src/modules/realtime/websocket.service.ts`
- `apps/api/src/modules/checkout/checkout.service.ts`
- `apps/api/src/modules/oms/oms.service.ts`
- `apps/api/src/common/http/http-client.ts`
- `apps/api/src/common/middleware/auth.ts`
- `apps/api/src/modules/health/health.routes.ts`
- `apps/api/src/modules/audit/audit.routes.ts`
- `apps/api/src/modules/audit/audit.service.ts`
- `apps/api/src/modules/system/system.service.ts`
- `apps/api/src/modules/system/system.controller.ts`
- `apps/api/src/integrations/email/email-adapter.ts`
- `apps/api/src/modules/support/support.routes.ts`
- `apps/api/src/modules/support/https-email.service.ts`
- `apps/api/src/modules/users/user.service.ts`
- `apps/api/src/modules/users/user.model.ts`
- `apps/web/src/pages/admin/AdminWorkspace.tsx`
- `apps/web/src/pages/oms/OmsWorkspace.tsx`
- `apps/web/vite.config.ts`
- `docs/upgrade/FINDINGS.csv`
- `docs/upgrade/PHASE-8.md`

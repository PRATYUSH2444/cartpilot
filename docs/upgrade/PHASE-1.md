# Phase 1 — P0 Security Exploits Closed (`SEC-P0-01` .. `SEC-P0-07`)

**Status:** COMPLETE (`LINT=0`, `BUILD=0`, `TEST=0`)  
**Finding Register:** [`docs/upgrade/FINDINGS.csv`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/docs/upgrade/FINDINGS.csv)  
**Regression Test Suite:** [`apps/api/src/test/phase-1-security-p0.test.ts`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/apps/api/src/test/phase-1-security-p0.test.ts)

---

## 1. Findings Fixed & Proven

Every vulnerability below was first reproduced as a failing exploit test in `phase-1-security-p0.test.ts`, fixed at the root cause, and re-verified against the full monorepo build, lint, and test suite.

| Finding ID  | Register Status | Root Cause & Fix Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Proving Test(s)                                                                                    |
| ----------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `SEC-P0-01` | `fixed`         | `POST /api/v1/auth/sync` (`auth.controller.ts`, `auth.service.ts`) now requires `Authorization: Bearer <clerkJwt>`, verifies it via `@clerk/backend` (`verifyToken` + `createClerkClient`), sources `clerkUserId` (`sub`) and verified `email` strictly from Clerk claims/API, ignores `req.body.role` (`CUSTOMER` only for new accounts), and forbids linking/impersonating `ADMIN` or `OMS_OPERATOR`.                                                                                                                                                                                                     | `phase-1-security-p0.test.ts` (`SEC-P0-01`), `auth.test.ts`                                        |
| `SEC-P0-02` | `fixed`         | `MerchantService.inviteStaff()` (`merchant.service.ts`) now requires `merchant.status === 'APPROVED' && merchant.isActive`, forbids inviting `ADMIN`/`OMS_OPERATOR` emails, and omits `inviteToken`/`devInviteLink` from HTTP JSON responses. `MerchantService.acceptStaffInvite()` rejects unapproved stores and `ADMIN`/`OMS_OPERATOR` users, requires existing users to verify their current password via `bcrypt.compare`, and mints sessions with `isMfaVerified: false`. `AuthService.generateAccessToken()` & `loginUser()` no longer default `ADMIN` logins to `isMfaVerified: true` in production. | `phase-1-security-p0.test.ts` (`SEC-P0-02`), `phase-02-auth-roles.test.ts`                         |
| `SEC-P0-03` | `fixed`         | Removed the unverified free-money endpoint `POST /api/v1/users/wallet/top-up` (`user.routes.ts`), `UserController.topUpWallet` (`user.controller.ts`), and `UserService.topUpWallet` (`user.service.ts`). All wallet top-ups go through `/wallet/topup/intent` + verified `/wallet/topup/verify` / webhook.                                                                                                                                                                                                                                                                                                 | `phase-1-security-p0.test.ts` (`SEC-P0-03`)                                                        |
| `SEC-P0-04` | `fixed`         | `PaymentService.verifyPayment()` (`payment.service.ts`) now reads `resolvedMethod` strictly from DB (`payment.method                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                                                    | order.paymentMethod`) instead of client `razorpayPaymentId` prefixes (`cod_`/`wallet_`). Gateway signature simulation (`sim_`/`test_`/`simulated_test_signature`) is disabled whenever `env.isProduction`or live keys exist.`RazorpayGateway.verifyPaymentSignature()` (`razorpay.gateway.ts`) fails closed when keys are missing/placeholders in production. | `phase-1-security-p0.test.ts` (`SEC-P0-04`), `core-functional-upgrades.test.ts`, `phase-08-acceptance-concurrency.test.ts` |
| `SEC-P0-05` | `fixed`         | Removed auto-creation of `admin@cartpilot.com` (`Admin1234!`), pre-auth auto-unsuspend/unlock, and hardcoded password backdoors (`Admin1234!`, `AdminPassword123!`, `AdminInitial1234!`) from `AuthService.adminLogin()` (`auth.service.ts`). Dispatches MFA OTP out-of-band via `emailAdapter.sendEmailVerification`, and gates `simulatedMfaCode` / `OtpService.sendOtp()` `simulatedCode` strictly behind `!env.isProduction && (env.ALLOW_DEV_OTP                                                                                                                                                       |                                                                                                    | env.NODE_ENV === 'test')` (failing closed in production when Twilio is unconfigured).                                                                                                                                                                                                                                                                         | `phase-1-security-p0.test.ts` (`SEC-P0-05`), `admin-mfa.test.ts`                                                           |
| `SEC-P0-06` | `fixed`         | Removed the global `*.vercel.app` allowlist and `*` wildcard acceptance from `isAllowedOrigin()` (`csrf-guard.ts`). CORS & CSRF now allow only exact configured `CORS_ORIGIN` / `CLIENT_ORIGIN` origins (plus loopback/RFC-1918 LAN in non-production).                                                                                                                                                                                                                                                                                                                                                     | `phase-1-security-p0.test.ts` (`SEC-P0-06`), `csrf-defense.test.ts`, `phase-02-auth-roles.test.ts` |
| `SEC-P0-07` | `fixed`         | `TwilioSmsService.handleClerkSmsWebhook()` (`twilio-sms.service.ts`) now fails closed (`401 UnauthorizedError`) if `CLERK_SMS_WEBHOOK_SECRET` / `CLERK_WEBHOOK_SECRET` is unset or if `svix` signature verification fails (`AuthService.handleClerkWebhook()` also updated for `svix@2.11.1` void return semantics).                                                                                                                                                                                                                                                                                        | `phase-1-security-p0.test.ts` (`SEC-P0-07`), `twilio-sms.test.ts`                                  |

---

## 2. Files Changed & Added

### Added

- `apps/api/src/test/phase-1-security-p0.test.ts`
- `docs/upgrade/PHASE-1.md`

### Modified

- `apps/api/src/modules/auth/auth.controller.ts`
- `apps/api/src/modules/auth/auth.service.ts`
- `apps/api/src/modules/auth/otp.service.ts`
- `apps/api/src/modules/merchants/merchant.service.ts`
- `apps/api/src/modules/users/user.routes.ts`
- `apps/api/src/modules/users/user.controller.ts`
- `apps/api/src/modules/users/user.service.ts`
- `apps/api/src/modules/payments/payment.service.ts`
- `apps/api/src/modules/payments/razorpay.gateway.ts`
- `apps/api/src/common/middleware/csrf-guard.ts`
- `apps/api/src/modules/sms/twilio-sms.service.ts`
- `apps/api/src/modules/auth/auth.test.ts`
- `apps/api/src/test/csrf-defense.test.ts`
- `apps/api/src/test/phase-02-auth-roles.test.ts`
- `apps/api/src/modules/sms/twilio-sms.test.ts`
- `docs/upgrade/FINDINGS.csv`

---

## 3. Migrations & Environment Variables

- **Migrations:** None in Phase 1 (DB schema/index migrations start in Phase 2).
- **Environment Requirements Verified:**
  - Production deployments MUST explicitly list the production Vercel origin(s) in `CORS_ORIGIN` and `CLIENT_ORIGIN` (`*.vercel.app` wildcards are no longer accepted).
  - `CLERK_SMS_WEBHOOK_SECRET` (or `CLERK_WEBHOOK_SECRET`) is mandatory for `/api/v1/webhooks/clerk-sms`.
  - `ALLOW_DEV_OTP` remains `false` in `render.yaml` (`NODE_ENV=production` disables all `simulatedMfaCode` and `simulatedCode` emissions).

---

## 4. Verification Results (Post-Final-Edit)

1. **`npm run lint`:** `0` errors across `@cartpilot/api` and `@cartpilot/web` (`211` warnings on `@cartpilot/web`, `LINT=0`).
2. **`npm run build`:** `@cartpilot/api` `tsc` and `@cartpilot/web` `tsc && vite build` succeeded cleanly (`BUILD=0`).
3. **`npm test`:**
   - `@cartpilot/api`: `42 passed (42)` test files, `298 passed (298)` tests (`0` failed, `0` skipped).
   - `@cartpilot/web`: `4 passed (4)` test files, `22 passed (22)` tests (`0` failed, `0` skipped).

---

## 5. Remaining Risks & Next Phase

- **Phase 2 Scope (next):** `DB-P0-01` (`StockReservationModel` TTL `expireAfterSeconds: 0` deleting active/consumed reservations), `INV-P1-01` (multi-store `reserveStock` checking per-store `onHand - reserved` rather than aggregate stock), `SUP-P1-01` (supply price tamper / transactional GRN / float qty / approval check), and `DB-P2-02` (unique/compound DB indexes + N+1 elimination in `getStoreInventory`), plus additive/idempotent migration script(s).

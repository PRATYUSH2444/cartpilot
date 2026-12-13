# Phase 4 & 5 — AI Agent Routing, Chat History, Card Rehydration & Recipe Intelligence (`AI-P0-01` .. `AI-P1-09`)

**Status:** COMPLETE (`LINT=0`, `BUILD=0`, `TEST=0`)  
**Finding Register:** [`docs/upgrade/FINDINGS.csv`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/docs/upgrade/FINDINGS.csv)  
**Regression Test Suite:** [`apps/api/src/test/phase-4-ai-chat-recipe.test.ts`](file:///c:/Users/praka/Desktop/MP-SEM-8/agentic_e_commerce/apps/api/src/test/phase-4-ai-chat-recipe.test.ts)

---

## 1. Findings Fixed & Proven

Every defect across the conversational AI router, chat persistence/rehydration, recipe planning cache, ingredient intelligence matcher, LLM adapters, and interactive frontend chat cards was reproduced with a failing test first, fixed end-to-end, and verified against the full monorepo suite.

| Finding ID | Register Status | Root Cause & Fix Implemented                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Proving Test(s)                                                                         |
| ---------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `AI-P0-01` | `fixed`         | Added explicit dish-intent gating (`isExplicitRecipeIntent`) and non-recipe exclusions (`NON_RECIPE_INTENT_PATTERNS`) in `ChatRouterService.route()` (`chat-router.service.ts`) so open-ended Q&A, budget baskets, ingredient-based queries, cart commands, and catalog searches return `handled: false` and invoke `AgentService.runTurn()` instead of falling through to the recipe planner. Updated Step 4 (`show cart`) to return live `CartService.getOrCreateActiveCart(userId)` with authoritative pricing, and narrowed Step 4c so multi-clause replacements route to `AgentService`.                                                 | `phase-4-ai-chat-recipe.test.ts` (`AI-P0-01`), `chat.test.ts`                           |
| `AI-P0-02` | `fixed`         | Stopped `RecipePlannerService.getOrPlanRecipe()` (`recipe-planner.service.ts`) from persisting `deterministic_fallback` plans into `RecipePlanModel`, and filtered `RecipePlanModel.findOne` queries (`sourceModel: { $ne: 'deterministic_fallback' }`) so legacy fallback entries are ignored and overwritten via `findOneAndUpdate`.                                                                                                                                                                                                                                                                                                        | `phase-4-ai-chat-recipe.test.ts` (`AI-P0-02`), `recipe.test.ts`                         |
| `AI-P1-03` | `fixed`         | Updated `ChatService.sendMessage()` (`chat.service.ts`) to fetch `.sort({ createdAt: -1, _id: -1 }).limit(20)` and `.reverse()`, passing the most recent 20 turns chronologically to `AgentService.runTurn()` rather than truncating messages after turn 20.                                                                                                                                                                                                                                                                                                                                                                                  | `phase-4-ai-chat-recipe.test.ts` (`AI-P1-03`)                                           |
| `AI-P1-04` | `fixed`         | Rehydrated `cart` cards in both `ChatService.getSessionWithMessages()` and `ChatService.appendCardMessage()` using `CartService.buildCartResponse(cart)` (made `public static` in `cart.service.ts`), restoring live `items`, `pricing`, and non-zero `totalPaise`. Added `SessionIdParamSchema` and `AppendCardSchema` (`chat.schema.ts`, `chat.routes.ts`), validated `sessionId` before `ObjectId` instantiation, and enforced server-side `sender = 'AGENT'` in `ChatController.appendCard()` (`chat.controller.ts`).                                                                                                                     | `phase-4-ai-chat-recipe.test.ts` (`AI-P1-04`), `s2-addendum-server-owned-cards.test.ts` |
| `AI-P1-05` | `fixed`         | Replaced no-op handlers in `AIShopScreen.tsx` (`onClearCart={() => {}}`, `onInitiateCheckout={() => {}}`, `onAdvanceFulfillment={() => {}}`) with real `onClearCart`, `onInitiateCheckout`, and `onTrackOrder` props wired from `ShopperWorkspace.tsx` (`handleClearCart`, checkout modal launcher with `evaluatePolicy()`, and orders sheet launcher).                                                                                                                                                                                                                                                                                       | `AIShopScreen.tsx`, `ShopperWorkspace.tsx`, `@cartpilot/web` `eslint` + `vite build`    |
| `AI-P1-06` | `fixed`         | Updated `compactToolResult()` (`agent.service.ts`) to preserve `productId`, `packCount`, and `alternativeProductId` for `matchIngredientsToCatalog`, `resolveRecipe`, `searchCatalog`, and `getCart`. Fixed `IngredientIntelligenceService.matchIngredientsToCatalog()` (`ingredient-intelligence.service.ts`) and `CatalogMatcherService` (`catalog-matcher.service.ts`) to enforce `{ isActive: true, approvalStatus: 'APPROVED' }` (removing nonexistent `isPublished`/`isArchived` filters), escape all regex terms (`escapeRegex`), and normalize product `packageSize`/`packageUnit` (`KG -> G`, `L -> ML`) when computing pack counts. | `phase-4-ai-chat-recipe.test.ts` (`AI-P1-06`)                                           |
| `AI-P1-07` | `fixed`         | Verified model alignment (`GEMINI_MODEL=gemini-2.5-flash`) with startup verification (`model-verifier.ts`) and full end-to-end agent routing in `phase-4-ai-chat-recipe.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `phase-0-config-http.test.ts`, `phase-4-ai-chat-recipe.test.ts`                         |
| `AI-P1-08` | `fixed`         | Updated `OpenAIProvider.generateResponse()` (`openai.provider.ts`) to read `m.toolCallId \|\| m.toolCalls?.[0]?.id` when correlating tool outputs, preserving multi-step sandbox tool chaining across providers.                                                                                                                                                                                                                                                                                                                                                                                                                              | `phase-4-ai-chat-recipe.test.ts`, `s4-assistant-workflows.test.ts`                      |
| `AI-P1-09` | `fixed`         | Hardened `CatalogMatcherService` (`catalog-matcher.service.ts`) alongside `IngredientIntelligenceService` with `approvalStatus: 'APPROVED'` and `escapeRegex` safety across exact, alias, and fuzzy product fallbacks.                                                                                                                                                                                                                                                                                                                                                                                                                        | `phase-4-ai-chat-recipe.test.ts`, `recipe.test.ts`                                      |

---

## 2. Files Changed & Added

### Added

- `apps/api/src/test/phase-4-ai-chat-recipe.test.ts`
- `docs/upgrade/PHASE-4.md`

### Modified

- `apps/api/src/modules/chat/chat-router.service.ts`
- `apps/api/src/modules/chat/chat.service.ts`
- `apps/api/src/modules/chat/chat.controller.ts`
- `apps/api/src/modules/chat/chat.routes.ts`
- `apps/api/src/modules/chat/chat.schema.ts`
- `apps/api/src/modules/agent/agent.service.ts`
- `apps/api/src/modules/recipe/recipe-planner.service.ts`
- `apps/api/src/modules/recipe/catalog-matcher.service.ts`
- `apps/api/src/modules/catalog/ingredient-intelligence.service.ts`
- `apps/api/src/modules/cart/cart.service.ts`
- `apps/api/src/integrations/llm/openai.provider.ts`
- `apps/web/src/components/shopper/AIShopScreen.tsx`
- `apps/web/src/pages/shopper/ShopperWorkspace.tsx`
- `docs/upgrade/FINDINGS.csv`

---

## 3. Migrations & Environment Variables

- **Migrations:** None required (`RecipePlannerService` automatically bypasses and overwrites legacy `deterministic_fallback` rows in `recipe_plans`).
- **New Env Vars:** None introduced.

---

## 4. Verification Results (Post-Final-Edit)

1. **`npm run lint`:** `0` errors across `@cartpilot/api` and `@cartpilot/web` (`LINT=0`).
2. **`npm run build`:** `@cartpilot/api` (`tsc`) and `@cartpilot/web` (`tsc && vite build`) succeeded cleanly (`BUILD=0`).
3. **`npm test`:**
   - `@cartpilot/api`: `45 passed (45)` test files, `310 passed (310)` tests (`0` failed, `0` skipped).
   - `@cartpilot/web`: `4 passed (4)` test files, `22 passed (22)` tests (`0` failed, `0` skipped).

---

## 5. Remaining Risks & Next Phase

- **Open Decision (`TG-01`):** Empty `apps/api/src/modules/telegram` directory disposition remains pending.
- **Phase 6 Scope (next):** Checkout, Cart, Coupons, Payments & Wallet Concurrency Hardening (`CHK-P1-01`, `CHK-P1-02`, `CHK-P2-03`, `CART-P1-01`, `CPN-P1-01`, `PAY-P1-01`, `WAL-P1-01`).

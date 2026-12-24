# CartPilot AI Shopping Assistant Audit (`AI_AUDIT.md`)

**Step 0 End-to-End Trace & Architectural Findings**  
Date: 2026-12-24 · Scope: Frontend (`apps/web`), Backend (`apps/api`), Database (`MongoDB`), WebSockets (`ws`), Gemini Integration & Admin Tooling.

---

## 1. Current End-to-End Trace (UI → API → DB → UI)

```
User types in AIShopScreen.tsx
  └─▶ ShopperWorkspace.tsx: handleSendMessage()
        └─▶ POST /api/v1/chat/sessions/:id/messages (no SSE progress; 4000-char limit; no duplicate guard)
              └─▶ ChatService.sendMessage()
                    ├─▶ Saves USER ChatMessage
                    ├─▶ Extracts activeDish/activeServings only from last `items` card in history (last 20 msgs)
                    ├─▶ Pass 1: ChatRouterService.route()
                    │     ├─ Injection regex check, Hi/Thanks/Help, "show cart", "reorder", "substitutes for X"
                    │     ├─ Servings rescale ("for 6") ONLY if activeDish exists
                    │     ├─ Non-veg word rewrite -> forces "Paneer" replacement notice
                    │     └─ isExplicitRecipeIntent() -> checks 11 seed recipes / regex -> RecipePlannerService
                    │           ├─ SEED_RECIPES (11 dishes in memory)
                    │           ├─ RecipePlanModel (`recipe_plans` collection)
                    │           └─ planWithGemini() -> on error/missing key: buildFallbackPlan() (ALWAYS returns 9 fixed paneer items!)
                    └─▶ Pass 2 (everything unmatched by Router): AgentService.runTurn()
                          ├─ Multi-turn loop (maxLoops = 3)
                          ├─ Sends 6 history turns + 2.5 KB system prompt + tool JSON schemas
                          ├─ Calls LLMFactory.getProvider() (MockLLMProvider in test / non-configured; GeminiProvider HTTP `generateContent` otherwise)
                          └─ Returns FREE-FORM MODEL PROSE directly to user (answers off-topic Qs, general knowledge, tech stack, etc.)
```

---

## 2. Specific Defects & Architectural Gaps Found

### A. Router (`apps/api/src/modules/chat/chat-router.service.ts`)

1. **No Guard Layer:** `SendMessageSchema` allows up to `4000` characters (`apps/api/src/modules/chat/chat.schema.ts`), with no duplicate-message check or per-user AI call budget.
2. **Loose Recipe Matching & Missing Hinglish Cart/Order Commands:** Misses direct Hinglish/Hindi commands such as `"2 kilo aloo daal do"`, `"aloo tamatar hatao"`, `"meraa order kaha hai"`, `"checkout karo"`, `"2000 budget hai"` as grounded actions, and instead routes unmatched messages straight into `AgentService.runTurn()`.
3. **Out-of-Scope Leak (Unbounded Chatbot):** No deterministic out-of-scope rejection for general knowledge (`"Who is the President of India?"`, `"What is the weather?"`, `"What is the tech stack?"`, coding, trivia, chitchat). Everything falls through to the LLM and consumes tokens answering non-grocery topics.
4. **Forced Veg Store Rewrite:** Non-veg mentions rewrite queries to `"Paneer"` with `"100% pure vegetarian"` branding instead of honest catalog-availability matching.

### B. Mock LLM & Production Leakage (`mock-llm.provider.ts`, `llm-factory.ts`, `env.config.ts`)

1. **Mock LLM still wired:** `LLMFactory.getProvider()` instantiates `MockLLMProvider` in `env.NODE_ENV === 'test'` or whenever keys are missing/fallback; `envSchema` still allows `AI_PROVIDER='mock'` at schema level (rejected only inside `.superRefine()` for `production`).
2. **Duplicate Providers & Stale Models:** `GeminiProvider` calls raw REST `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` via `httpRequest` instead of the official `@google/genai` SDK (`>= 3.2.0`) Interactions API; candidate list defaults to `['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']` (sending `temperature: 0.2`, `topP: 0.8`, `maxOutputTokens: 1024`, no `thinking_level: 'minimal'`).

### C. Fixed Fallback Recipe List & Cache (`recipe-planner.service.ts`, `recipe-seed.data.ts`, `recipe-plan.model.ts`)

1. **Same Unrelated Cart Bug (`buildFallbackPlan`):** When remote Gemini fails or keys are unconfigured, `RecipePlannerService.planWithGemini()` falls back to `buildFallbackPlan()`, which returns the **exact same 9 ingredients** (`paneer`, `tomato`, `onion`, `ginger`, `garlic`, `ghee`, `jeera`, `garam_masala`, `salt`) for _any_ unmatched dish name. Unmatched prompts appear to succeed with unrelated Paneer ingredients.
2. **Thin Dish Library (11 dishes only):** `SEED_RECIPES` only covers `11` Indian dishes (`paneer_butter_masala`, `paneer_pulao`, `paneer_biryani`, `dal_tadka`, `dal_makhani`, `palak_paneer`, `chole_masala`, `rajma_masala`, `aloo_matar`, `pav_bhaji`, `khichdi`), with no `reviewed` / human-review marker and no Admin recipe editor.
3. **No `canonical_ingredients`, No `ai_cache`, No `ai_usage`:**
   - **3 competing matchers** exist (`CatalogMatcherService` N+1 Mongoose queries per ingredient, `IngredientIntelligenceService` in-memory veg scan, `RecipeService` legacy static spec).
   - No `canonical_ingredients` MongoDB collection mapping normalized Hindi/English/Hinglish aliases to verified product IDs & same-category substitutes.
   - No `ai_cache` (normalized message → structured NLU intent with version + TTL, intentionally excluding price/stock).
   - No `ai_usage` telemetry collection tracking daily calls, token consumption, cache/library hit rates, model fallbacks, or errors.

### D. Token Waste, Guardrails & Fallbacks (`agent.service.ts`, `gemini.provider.ts`)

1. **High-Token Multi-Turn Agent Loop:** `AgentService.runTurn()` runs up to `3` sequential LLM round-trips per user message, sending a ~650-token `SYSTEM_PROMPT`, last 6 full-text chat messages, and verbose tool declarations.
2. **Model-Written Text Shown Directly:** Unconstrained `llmResponse.text` is persisted as `AGENT` response instead of deterministic templates driven strictly by structured intent/JSON validated with Zod.
3. **Missing Quota, Circuit Breaker & 429 Handling:**
   - No 8 s timeout + single retry backoff before fallback across models.
   - No HTTP 429 `Retry-After` / per-minute vs per-day quota parsing (marking a model exhausted until midnight Pacific Time).
   - No per-model circuit breaker, global daily API call cap, or per-user daily AI limit.
   - No privacy scrub check guaranteeing zero user name/phone/address/order PII leaves the server.

### E. History, Cards, Rehydration & UX (`chat.service.ts`, `AIShopScreen.tsx`, `ItemsCard.tsx`, `ShopperWorkspace.tsx`)

1. **Stale Cards on Reload / Device Sync:** `ChatService.getSessionWithMessages()` only rehydrates `resourceType` ∈ `order | payment | approval | rules | cart`. Saved `'items'` recipe cards store frozen product prices/stock in `cardData` — **never refreshing live price or stock on reload**, and fail if merchants update price or stock happens to go out of stock.
2. **Client-Side Scaling Bug:** Changing servings via the `ItemsCard.tsx` stepper multiplies pack counts purely in React memory (`Math.round(rawPackCount * scaleRatio)`) without calling the server to recalculate sublinear spices, unit conversions (`g -> kg`, `ml -> l`), pack-size rounding, or live inventory.
3. **No Streaming Stages / Clear Chat / Feedback / Voice / Undo:**
   - Chat requests show a generic spinner without real server progress (`Understanding → Checking stock → Ready`) via SSE or existing WS.
   - No clear-chat endpoint (`DELETE` only deletes the entire session drawer entry), no thumbs-up/down feedback endpoint, no voice input button in `AIShopScreen.tsx`, and no 1-tap Undo toast when adding card items to the cart.

### F. Keys, Configuration & Admin Visibility (`env.config.ts`, `IntegrationsModal.tsx`, `system.*`)

1. **`VITE_*` Key Safety:** Verified zero AI keys exist in `apps/web/src` (`GEMINI_API_KEY` stays strictly server-side). `SystemSettingModel` encrypts optional admin runtime keys via AES-256-GCM + HKDF, though `.github` / Render should keep one configured `GEMINI_API_KEY` from one project.
2. **Admin Visibility Gap:** `IntegrationsModal.tsx` only pings connectivity (`say "CartPilot AI is online"`). It shows no calls/day, token usage, cache hit rate, recipe library hit rate, circuit/fallback status, error counters, or recipe moderation (`reviewed`) UI.

---

## 3. Target Grounded Architecture (Phases 1–6)

1. **Collections & Schema:** Upgrade `chat_sessions` (lightweight active state: `lastDish`, `servings`, `lastItemIds`, feedback metadata) and `chat_messages` (structured cards + feedback + live rehydration metadata); add `recipes` (100+ dishes, `needsReview` flag, aliases, servings), `canonical_ingredients` (EN/HI/Hinglish aliases → `productIds` + substitutes), `ai_cache` (normalized versioned intent cache with TTL, zero price/stock), and `ai_usage` (daily counters, tokens, cache/library hit/miss, fallbacks, errors).
2. **Zero-Token Pipeline First:** Guard (max 300 chars, rate limit, duplicate check) → Rule Router (EN/HI/Hinglish greetings, cart/order/checkout/search/substitutes/follow-ups, obvious out-of-scope rejection) → Recipe Library (100+ dishes) → Normalized Versioned `ai_cache`.
3. **Single Grounded `@google/genai` Call Only When Unresolved:** Official `@google/genai` (`3.12.0`), Interactions API, verified model chain `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-2.5-flash-lite`, `thinking_level: 'minimal'` on 3.x, strict Zod-validated JSON intent schema (`dish | product_list | cart_action | order_help | out_of_scope | unclear`), system instruction `< 200` tokens, zero PII, 8s timeout, 429 per-minute vs per-day PT reset, circuit breaker & daily budget caps, degraded keyword fallback (`"Smart suggestions are busy"`).
4. **Deterministic Catalog & Server Cart:** Match aliases → fuzzy → same-category substitute; scale quantities & pack sizes on server (`/chat/recalculate`); pantry basics default unchecked; live price/stock refresh on history load and pre-add; idempotent add-to-cart with Undo toast; normal checkout handoff only.
5. **Streaming UX & Admin Analytics:** Real SSE (`Understanding → Checking stock → Ready`) + WS sync; redesigned grounded `AIShopScreen` + `ItemsCard` (stepper, swaps, pantry toggle, clarification chips, voice input, feedback, clear chat) + Admin AI Usage & Recipe Review dashboard.

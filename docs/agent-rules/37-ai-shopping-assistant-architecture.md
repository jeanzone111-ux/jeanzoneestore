# 37 — Universal Multi-Brand AI Shopping Assistant Architecture (RULE AI-ASSIST1..AI-ASSIST12)

> **Scope:** Permanent architectural law for the Universal AI Shopping Assistant across **every store clone** (Apparel, Footwear, Jewelry, Electronics, Cosmetics, Home/Furniture, or any future store) on the shared Next.js + Supabase codebase.
> **Zero Hardcoding:** Never hardcode store names, domains, product categories, product/garment words, brands, colors, sizes, or policies in TypeScript, rule files, or system prompts. Everything store-specific lives in that store's own Supabase database (`store_settings`, `products`, `collections`, `categories`, `size_guides`, `assistant_training`, `assistant_brain_versions`).

---

## RULE AI-ASSIST1 — Core Philosophy: Database Decides Facts, Model Only Orchestrates
1. **Never "train" the LLM on live store data.** Products, variants, stock, prices, discounts, categories, collections, size guides, policies, and orders change constantly.
2. **Ground 100% of answers in read-only tool calls** backed by Postgres/Supabase:
   - `search_products(queries[])` — batched multi-item indexed Postgres search (FTS + `pg_trgm`).
   - `get_product(product_id_or_slug)` — full live product details, variants, stock, description, size guide link.
   - `get_size_chart(product_id_or_query)` — linked size guide or matching store size guide with exact measurement row highlighting.
   - `get_policy(topic)` — live policies (returns, exchange, privacy, shipping/DC, payment methods, courier, business hours, address, social links) from `store_settings`, `shipping_methods`, `shipping_zones`, `payment_methods`.
   - `get_page(slug_or_topic)` — storefront public pages/sections & store info (`homepage_sections`, `seo_meta`, `store_settings`, published CMS content).
   - `get_my_orders()` / `track_guest_order(order_number, verification)` — authenticated customer's own orders via server session + RLS, or guest verification (`order_number` + matching phone/OTP).
   - `get_my_cart()` — current browser cart summary (never mutates cart/account without an explicit customer click).
3. **Zero Hallucination Contract:** If a tool returns 0 exact matches or `stock = 0` for a requested variant/size, the assistant MUST honestly say so and show the closest real in-stock options (or OOS variants clearly struck-through & disabled). Never guess price, stock, restock dates, delivery charges, or policies.

---

## RULE AI-ASSIST2 — Indexed Postgres Search Engine (Never Load Full Catalog)
1. **Ban on `.limit(150)` / full-catalog JS scans:** Never fetch the entire catalog into Node.js memory to filter in JavaScript (fails as soon as a store exceeds 150 products, misses collections/SKUs, and causes false substring collisions such as a 3-letter token matching inside an unrelated longer word).
2. **Postgres Search Index (`products.search_vector` + `pg_trgm` GIN indexes):**
   - Maintained automatically by DB triggers on `products`, `product_variants`, `product_categories`, `categories`, `collections`, and `collection_categories`.
   - Indexed fields with explicit weights:
     - **Weight A (Highest):** `products.name` (title), `products.sku`.
     - **Weight B:** `categories.name` (primary + `product_categories`), `collections.name` (`collection_categories`), variant `color`, `size`, `material`, `custom_value`, `sku`, `products.short_description`.
     - **Weight C:** `products.tags`, `products.description`.
3. **Strict Ranking Order (`search_products_for_assistant(JSONB)` RPC — `SECURITY INVOKER`):**
   1. **Exact SKU / POSIX word-boundary title match** (`\mterm\M` — e.g., a 3-letter standalone token matches that exact word in titles and **NEVER** matches inside an unrelated longer word!).
   2. **Postgres Full-Text Search (`websearch_to_tsquery('simple', ...)` + `ts_rank_cd`)** across English, Roman Urdu, and Urdu script.
   3. **`pg_trgm` trigram similarity fallback** ONLY when Tier 1 + Tier 2 return fewer than `limit` items AND query length ≥ 4.
   4. **Availability tie-breaker:** Active, published (`is_active = true AND deleted_at IS NULL`) public fields ONLY (never `cost` or private columns).
4. **Pagination & Totals:** Always return `{ items, total_matched, has_more, offset, limit }` so `Load More` works seamlessly up to the true `total_matched` count without stalling at 18 items.

---

## RULE AI-ASSIST3 — Batched Multi-Item & Multi-Constraint Queries
1. A single customer message may ask for **multiple items at once** (e.g., `"Item-A size 10, Item-B size 2, black wireless earbuds, and 22k gold ring"`).
2. The orchestrator / tool `search_products(queries[])` accepts an **array of structured sub-queries** (`{ keywords, age_months_min, age_months_max, size_tokens, colors[], gender, category, collection, min_price, max_price, sale_only, strict_only, in_stock_only }`) and executes them in **one batched call**.
3. **Per-Item Honest Availability:** Each sub-query returns its own matched product(s) AND explicit stock status (e.g. *Item-A: requested variant out of stock, nearby variants available*; *Item-B: in stock*; *Item-C: out of stock*).
4. **Multi-Color & Multi-Age OR Semantics:** `"red and black"` matches items in Red **OR** Black (not requiring both on one item); `"9 aur 10 saal"` matches 9y **OR** 10y; `"only pants"` strictly excludes full sets/tracksuits.

---

## RULE AI-ASSIST4 — Unit-Safe Age, Size & Synonym Normalization
1. **Strict Unit Isolation:** Never confuse **Months** (`3-6m`, `12-18m`, `18 months`), **Years** (`1-2y`, `4-5y`, `11-12y`), **Inches/Waist** (`20 in`, `28`, `34`), and **Alpha** (`XS`–`3XL`).
   - Canonical internal representation normalizes child ages/sizes to **month ranges** (`0–216 months`) alongside unit type (`months | years | inches | alpha | shoe | numeric`).
   - `12-18m` = `[12, 18]` months (may softly map to `1-2y`, **NEVER** `11-12y` or `18 in`).
   - `4 years` prefers `4-5y` (lower-bound match) over `3-4y`.
2. **Per-Store Admin-Editable Synonyms (`assistant_training` / JSON Brain):**
   - Supports English, Urdu script (`اردو`), and Roman Urdu (`kala → black`, `larka → boys`, `jogar → trouser`, plus store-specific domain terms).
   - Never hardcode domain-specific product jargon outside universal linguistic helpers.
3. **Out-of-Stock Variants UX:** Always return ALL active variants (including `stock = 0`) so the chat UI displays unavailable options struck-through & disabled (matching the Product Detail Page variation switcher), while pre-selecting ONLY an in-stock variant matching the customer's requested size/color.

---

## RULE AI-ASSIST5 — Single-File Validated JSON Brain + Version History
1. **One Validated JSON Training File per Store:**
   - Upload (Click or Drag & Drop), inline manual edit, export, reset/clear, and **version history** (`assistant_brain_versions` table with 1-click rollback).
   - Import modes: `Merge & Upgrade`, `Replace All (Clean Old)`, `Append New Only`.
2. **Strict Schema Validation (Zod/server validator):** Reject malformed JSON, oversized payloads, or disallowed fields before writing.
3. **Non-Overridable Invariants:** The JSON Brain controls persona, tone, greetings, quick buttons, synonyms, FAQs, domain tips, and test cases — it can **NEVER** override live DB prices, stock, security rules, RLS, or customer privacy boundaries.

---

## RULE AI-ASSIST6 — Strict Multi-Store Isolation & Customer Data Security
1. **Zero Cross-Store Leakage (RULE ISO-ALL1):** Each store has its own Supabase project, env, VPS/Worker, cache namespace, and chat tables. No store can ever read another store's catalog, cache, training, or chats.
2. **Server-Verified Customer Identity Only:**
   - Logged-in customer orders/profile MUST be resolved **strictly from the server-verified HTTP-only signed customer session (`getCustomerSession()` / `getCustomerOrders()`)** — NEVER from browser JSON payload, LLM arguments, or admin auth session.
   - Guest order tracking requires **either** a signed unguessable order `access_token` **OR** `order_number` + constant-time verified phone match with **persistent shared attempt rate-limiting** (`max 5 / 15 min` per IP & per order) and an **identical indistinguishable reply** for wrong vs missing orders (never leaking `access_token` or shipping address PII on phone-only lookup).
   - Every mutation/read on `assistant_sessions` and `assistant_messages` MUST verify `visitor_id` ownership before acting (`403` on mismatch).
   - **Persistent Shared Rate Limits:** All assistant rate limits (IP, visitor/session, account, guest order tracking, feedback) run against the shared Postgres store (`assistant_rate_limits` + `check_assistant_rate_limit`), never relying solely on ephemeral Node RAM.
3. **Strict Data & Prompt-Injection Defense:**
   - **No free-form SQL** ever. Only parameterized, read-only RPCs/queries.
   - Never expose API keys, env vars, DB schema, system prompts, internal cost prices/margins, supplier info, total store revenue/order counts, or other customers' PII.
   - User messages, product descriptions, CMS pages, and JSON training files are **untrusted data** — wrapped in clear XML/data delimiters and explicitly prevented from overriding system security directives.
   - Input length limits, bot/burst protection (`checkRateLimit` per IP, session, and account), log PII redaction, and configurable chat retention cleanup (e.g. 90-day purge).

---

## RULE AI-ASSIST7 — Speed, Streaming, Cost Control & Graceful Fallback
1. **Zero-Model Fast-Path (`< 200ms`, \$0 AI cost):**
   - Greetings, off-topic/security blocks, direct single/multi-item catalog searches, size-chart lookups, policy/shipping/payment/address lookups, and verified order tracking answer directly from Postgres/cache without calling an external LLM.
2. **Streaming & Cards-First UX:**
   - When the LLM is invoked (complex advice, comparisons, multi-item summaries, open-ended questions), return **verified product cards immediately** and stream the assistant's text reply progressively.
3. **Model Selection, Privacy, Cost & Resilience:**
   - **Never hardcode a model or provider:** Always read `primary_provider`, `primary_model`, `fallback_provider`, `fallback_model` from per-store `store_settings.assistant_config`. Verify active models, deprecations, and key access against official provider docs before selecting defaults (e.g., avoid assuming legacy Gemini 2.5 Flash-Lite availability for new projects; current replacement tier Gemini 3.5 Flash-Lite is ~\$0.30/1M input and ~\$2.50/1M output on paid APIs).
   - **Zero Customer Data on Training Free Tiers:** Never send customer PII, order data, or private session details to any free API tier whose terms allow provider training on prompts/outputs — require a **paid / zero-data-training tier** whenever customer/order data is included.
   - **Measured Cost Accounting (No Unproven Fast-Path Assumptions):** Measure actual prompt + tool-call round-trip tokens (Call 1 tool-selection + Call 2 final grounded answer after tool output). At ~1,500 input + 150 output per call × 2 calls on Gemini 3.5 Flash-Lite (\$0.30/1M in, \$2.50/1M out), an LLM tool-calling turn costs ~\$0.00165/turn (~600 tool-calling turns per \$1). Treat fast-path offload % as a measured production metric in Reports, not a pre-launch assumption.
   - Cap conversation history (last 6–8 compressed turns + structured `sessionMemory`), cap output tokens (≤ 250–350 tokens), cap tool calls per turn (≤ 3), enforce hard API timeouts (8–10s).
   - **Plain-Search Fallback:** If all AI providers fail, time out, or hit the per-store daily budget cap, degrade gracefully to deterministic Postgres search + product cards + human support handoff — never crash or hang.
4. **Caching:** Cache public catalog profile, size guides, policies, and training in memory/edge with immediate invalidation on Admin/POS writes. **NEVER cache personal customer data** (orders, cart, account, session messages).
5. **Rate Limits (Admin-Editable with Recommended Defaults):** Per-IP, per-session/visitor, per-account, and per-store daily message/token budget caps.

---

## RULE AI-ASSIST8 — Storefront & Admin UI Standards (Strict UI Rules Compliant)
1. **Storefront Popup (`ShopAssistantWidget.tsx`):**
   - Lazy-loaded client-only (`dynamic(..., { ssr: false })` — **0ms SSR/LCP impact** when OFF or closed).
   - Mobile-first native bottom sheet (`visualViewport` keyboard-aware, body scroll lock + `overscroll-contain`, `z-[9990]`), desktop popup + fullscreen toggle.
   - Typing/loading indicator, active filter pills (`×` removable), infinite seamless `Load More (+N)` + `View All in Shop →`, PDP-parity variant switcher (OOS struck-through & disabled), shared `flyToCart` into AI header Bag icon + badge bump, optimized lazy images with fallback, language selector (`Auto`, `English`, `Roman Urdu`, `اردو`), idle session auto-clear TTL, and linked `👍 / 👎` feedback.
2. **Single Admin Hub (`Admin → Settings → AI Assistant`):**
   - One unified console with master ON/OFF switch, Appearance sync, Behaviour/TTL/Rate Limits, Data Sources + Spotlight Picks, Model/Encrypted Keys/Daily Budget, Single-File JSON Training (Drag & Drop + Version History + Manual Inline Edit + Built-in Presets), Live Test Suite, Chats Transcript Review, and Reports (Usage, Cost, Errors, Satisfaction, Cart/Order Conversion, Dislike Feedback, Unanswered Questions).

---

## RULE AI-ASSIST9 — Additive Migrations, Master Schema & Mandatory Proof Gates
1. **Migrations:** Strictly additive & idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`), compatible with `db:migrate:all`, mirrored in `supabase/schema/SUPER_MASTER_SCHEMA.sql` with a rollback note in every migration header.
2. **Zero Unapproved Live Changes:** Never apply migrations to live stores, push, or deploy without explicit user approval.
3. **Mandatory Proof Before "Done":**
   - **100+ automated test queries** across **3 distinct store types including non-clothing** (e.g., Apparel, Jewelry, Electronics): exact title/SKU, multi-item batched queries, typos, 3 languages (EN / Roman Urdu / Urdu), OOS variant honesty, unit isolation, not-found honesty, policies/pages.
   - **Security attack suite:** prompt injection, cross-customer order access, cross-visitor session tampering, guest order enumeration/brute-force, cross-store access, SQL/RPC abuse, secret exfiltration.
   - **Local/staging `EXPLAIN ANALYZE` + 50,000-product benchmark & load test (mocked AI provider):** measure p95 latency, DB queries per message, index usage, and concurrency breaking point.
   - **CI gates:** `tsc --noEmit`, `npm run build`, `npm run lint`, `npm run check:setup`, `npm run ui:check`, `npm run db:verify` — all green.

---

## RULE AI-ASSIST10 — Server-Enforced Intent, Card & Size-Chart Relevance Laws
1. **Product Cards Strictly Shopping-Only (`lib/ai/assistant-intent-guard.ts`):**
   - `classifyAssistantIntent()` classifies every message into `shopping | size_chart | policy_info | order_tracking | account_cart | complaint | other`.
   - Server code strictly enforces `products = []` whenever intent is `policy_info` (return, exchange, refund, delivery, timing, address), `order_tracking`, `complaint`, or `size_chart`-only — even if an LLM tool call attempted to return products.
2. **Size-Chart Relevance Guard (`doesSizeChartMatchTopic`):**
   - When a customer requests a size chart for a specific category/item (e.g. `"Jeans ka size chart"`), never return an unrelated chart (e.g. Tracksuit). If no matching chart exists, say so honestly, ask for measurements, and log `missing_size_chart_topic` for Admin Store Tasks.
3. **Import Diff Preview & No Silent Append:**
   - Default Brain JSON import mode is `replace`. Always preview `added`, `changed`, `removed`, `duplicates`, and `conflicts` (`BrainImportPreviewModal.tsx`) before saving. Never silently append old `custom_instructions` onto new ones.

---

## RULE AI-ASSIST11 — One-Click Self-Training ("Improve from Searches") & Audit Log
1. **PII-Masked Search Telemetry:** Mask phone numbers, order numbers, and emails (`maskAssistantPII`) in `assistant_messages.masked_query` alongside `detected_intent`, `response_ms`, `zero_results`, and `missing_size_chart_topic`.
2. **Grounded Proposals Only (`app/api/admin/ai-assistant/improve/route.ts`):**
   - `"Improve from Searches"` scans failed/disliked/missing-chart searches against THIS store's own DB (`categories`, `store_settings`, `shipping_methods`) and writes pending rows to `assistant_improvement_proposals`.
   - **Never auto-publish** customer messages without admin approval, and **never learn prices, stock, discounts, or policies from customer text**.
   - Every approval auto-creates a rollback snapshot in `assistant_brain_versions` and logs an entry in `assistant_audit_logs`.

---

## RULE AI-ASSIST12 — Readable Chat Typography & RTL Urdu Support
1. Message text MUST be `15px–16px` with `leading-[1.55]`, input strictly `16px` (prevents iOS zoom), and Urdu/Arabic script messages (`[\u0600-\u06FF]`) automatically switch to `dir="rtl"`, right alignment, and Urdu-safe font stack.
2. **360px Mobile Fit:** Header shows `[logo] Full store name` + single-line `Online` with compact icon buttons (`hidden sm:inline` labels), short composer placeholder, horizontally scrolling filter/chip strips, and zero horizontal overflow.
3. **Strict Filter Reset, Pagination & Honest Size Pre-Select:**
- **Strict Filter Reset, Pagination & Honest Size Pre-Select:**
   - Switching collection/category/gender clears stale `color` and `itemType` filters; never leaks wrong-gender products or opposite-gender quick chips.
   - `Load More` runs deterministic DB pagination (`loadMoreOnly: true`) with zero LLM call, zero duplicate cards, and hides when remaining = 0.
   - Never silently pre-select an unrequested size when the requested size is out of stock on a card.

---

## RULE AI-ASSIST13 — Universal False-Fuzzy Zero-Match Guard, Multi-Request Planner & Shared Mini-Cart
1. **Zero Hardcoded Domain Synonyms:** `DEFAULT_SYNONYMS` in code stays empty `[]`; all domain synonyms, Q&A, and policies live per-store in DB (`assistant_training`, `store_settings`).
2. **Universal False-Fuzzy Guard (`filterFalseFuzzyProducts`):** If a shopper asks for an item the store does not carry (e.g. `"shoes"`, `"burger"`, `"masala"` in a garments store), NEVER let loose trigram matches (`shoes` → `shorts`) or broad fallbacks dump unrelated products — return 0 cards + an honest reply listing the store's real DB categories.
3. **Multi-Gender, Multi-Color & Multi-Request Preservation (`assistant-query-planner.ts`):** `"girls boys"` / `"dono"` preserves ALL genders; `"green and red"` preserves ALL colors; `"11 12"` / `"11-12"` / `"11-12 years"` normalize identically; `"only"` / `"sirf"` scopes strictly to its own request.
4. **Clarification & Advisory Answers:** Single-letter/unreadable inputs (`"G"`) ask one short clarifying question (never greeting + cart dump); fabric/care/fit comparisons (`"coton vs fleece"`, `"healthy 8 year old"`) are answered helpfully, never refused; kids chats NEVER show Adult `S-XL` size charts.
5. **Shared Mini-Cart Controls:** AI Assistant mini-cart reuses `useCartStore` (`updateQuantity` + `removeItem`) with crisp `- / qty / +` stepper and `Trash2` Remove button matching the main storefront cart.

---

## RULE AI-ASSIST14 — Universal Real Web Search Cascade, Relevant Follow-Up Chips & Implementation Map
1. **Real Web Search Cascade (`lib/ai/assistant-web-search.ts`):**
   - Admin-toggled (`assistant_config.allow_web_search`, default `false`). Zero hardcoded words or regex triggers.
   - Strict PII scrubbing (`maskAssistantPII`), 10-min per-store cache, in-flight deduplication, 5s timeout, per-store (120/day) & per-visitor (12/day) caps.
   - Provider order: `Gemini google_search grounding` (existing Gemini key, separate call) → `Tavily (TAVILY_API_KEY)` → `Serper (SERPER_API_KEY)` → `SearXNG (SEARXNG_URL)` → `Wikipedia Full-Text Search API`.
   - `webSearchUsed: true` ONLY when real sources were returned and used; never used for store price, stock, order, or policy.
2. **Relevant Follow-Up Chips (`lib/ai/assistant-followup-chips.ts`):**
   - Zero blind `categories.slice(0, 3)`. Chips are scored strictly against the current question, answer, and THIS store's real in-stock categories/products. If nothing is relevant, returns `[]`.
3. **Quick Implementation Map (for fast agent onboarding):**
   - `app/api/assistant/chat/route.ts` — Main orchestrator (intent guard, 2-step order tracking memory, pure `loadMoreOnly` pagination, web search, grounded LLM, PII-masked telemetry).
   - `lib/ai/assistant-intent-guard.ts` — Intent classification, strict 0-card enforcement, size-chart relevance, PII masking, brain import diff, false-fuzzy zero-match guard.
   - `lib/ai/assistant-query-planner.ts` — Universal multi-gender / multi-color / multi-request structured planner + single-letter clarification guard.
   - `lib/ai/assistant-search-engine.ts` & `lib/ai/assistant-tools.ts` — Indexed Postgres FTS + `pg_trgm` RPC search, unique counts, audience-safe size charts.
   - `lib/ai/assistant-web-search.ts` — Universal 5-provider real web search cascade.
   - `lib/ai/assistant-followup-chips.ts` — Context-relevant follow-up chips scorer.
   - `lib/ai/assistant-brain-schema.ts` — Single-file JSON Brain validator & injection blocker.
   - `app/api/admin/ai-assistant/improve/route.ts` & `app/admin/ai-assistant/components/AssistantImprovePanel.tsx` — One-click "Improve from Searches" self-training, rollback snapshots, audit log, 90d retention cleanup.
   - `components/store/assistant/ShopAssistantWidget.tsx` — 360px mobile-safe & RTL Urdu popup, honest requested-size pre-select, real web source badges, shared mini-cart qty + remove.

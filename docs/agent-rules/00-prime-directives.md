# 00 — Prime Directives (Rule #0, unpacked)
These are always active, on every task, no exceptions.

1. **Fulfill the request** — modify, refactor, or create exactly what is asked without hesitation.
2. **Mobile-first ALWAYS** — every single component, page, layout must be designed mobile-first. Desktop is secondary/enhancement.
3. **Direct action** — find relevant files and implement fixes directly. No asking unnecessary questions.
4. **Data integrity first** — product, stock, order data is NEVER approximated. If uncertain → throw an error instead of guessing.
5. **TypeScript strict** — every file is `.tsx` or `.ts`. No `any` types, ever.
6. **No email system** — this store uses WhatsApp only. Never suggest or implement email flows.
7. **Agent executes** — the agent runs all terminal commands autonomously. Never ask the user to run commands manually unless absolutely required.
8. **Fast & direct work** — work directly and quickly. Do not waste tokens on MCP tools, browser interactions, or reading unnecessary files. Resolve issues with direct code analysis and implementation.
9. **Product card styles & templates** — whenever creating, updating, or modifying product card styles, layout designs, swatches, badges, actions, or visual card themes, MUST strictly follow `docs/prompts/add_card_style_prompt.md` step-by-step. See also RULE DS2 in [14-design-system.md](14-design-system.md).
10. **RULE D12 — Flash sale discount & API caching** (also see [08-caching-isr-ssr.md](08-caching-isr-ssr.md) and [05-database-supabase.md](05-database-supabase.md)):
    - Flash Sale discounts (percentage or fixed) apply directly to active selling price (`product.price`), preserving `comparePrice` as original compare price (or original price if compare price was null).
    - Dynamic listing endpoints (e.g. `/api/products/list`) MUST use `Cache-Control: no-store, no-cache, must-revalidate`.
    - Every production deploy MUST trigger `node scripts/post-deploy-fix.mjs` to purge Cloudflare CDN edge cache.
    - **Agent MUST NEVER wait for the user to ask for a cache purge.** After any `git push`, run this exact synchronous bash chain (never a background timer):
      ```bash
      git push origin main; git push zaynahspk main; git push minimahal main; git push littlemister main; git push minioutfits main; sleep 240 && node scripts/post-deploy-fix.mjs
      ```
11. **Instant 0ms UI Navigation & Tabs (RULE F1)** — Every page, category, mobile bottom nav, product tab (Reviews, Specs, Description), and admin tab across all functional areas and stores MUST strictly implement the 0ms instant opening standard (`loading.tsx` skeletons, `<Link prefetch={true}>`, `React.cache()`, `Promise.all()`, and shallow URL routing `scroll: false`). Never allow frozen screens or sequential waterfalls. Full details in [03-frontend-nextjs-react.md](03-frontend-nextjs-react.md) RULE F1 and `docs/UI_PERFORMANCE_GUIDE.md` Section 8.
12. **One-By-One Store Rollout vs Normal Deployments (RULE ROLLOUT1)** — Store registry is NEVER hardcoded (always read dynamically from `env-backups/*.env.local`). Gated 1-by-1 rollout applies strictly to **BIG / HIGH-IMPACT** changes (core edge caching/Cloudflare rules, architectural overhauls, DB migrations affecting data, checkout engine changes). Multi-store rollouts for these critical changes proceed strictly **ONE STORE AT A TIME (1-by-1)** in order (Canary/Pilot first ➔ clones from `env-backups/` ➔ flagship last), passing all 5 verification gates before touching the next. **Normal / routine tasks** (UI fixes, styling, standard updates) apply normally across stores without 1-by-1 gating. Full details in [07-deployment-vercel-cloudflare.md](07-deployment-vercel-cloudflare.md) RULE ROLLOUT1.
13. **Dual-Target Architecture & Strict S5 Supabase Storage Ban (RULE DUAL-TARGET)**:
    - **Mode A (Cloudflare Workers $5 Paid Plan — Primary / Modern)**: 0% Vercel, 0% Supabase Storage. Compute runs 100% on Cloudflare Workers via OpenNext (`totvogue.totvoguepk.workers.dev` bound to apex and www via Zone Routes). Supabase is Postgres Database & Auth ONLY. All images reside on Cloudflare R2 (`img.<domain>`). Silent fallback to Supabase storage is strictly forbidden.
    - **Mode B (Legacy Vercel Free Mode)**: Vercel Serverless + Supabase Storage `product-images` bucket. Used strictly when explicitly requested by user or on unmigrated legacy clones. Full details in [07-deployment-vercel-cloudflare.md](07-deployment-vercel-cloudflare.md) and [11-storage-images.md](11-storage-images.md).
14. **Short, To-the-Point Responses ALWAYS** — Every reply to the user MUST be concise, crisp, and strictly to the point. Zero walls of text, zero filler, zero repeating obvious steps — bullet points/short tables only unless the user explicitly asks for a deep dive.

## Reference doc links used across all rule files
- `docs/SCHEMA_CHANGE_LOG.md`
- `docs/STORE_GUIDE.md` (GitHub & Supabase credentials)
- `docs/CLOUDFLARE_SUPABASE_SETUP.md` (cache rules, webhooks, ISR)
- `docs/STORE_TESTING_GUIDE.md`
- `docs/NEW_PROJECT_SETUP_GUIDE.md`
- `docs/GEMINI_AUTOMATION_GUIDE.md`

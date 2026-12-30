import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  searchAssistantMultiItem,
  getStoreOperationsSnapshot,
  fetchSizeChartForProduct,
  fetchAssistantSizeChart,
  type AssistantProductDTO,
  type AssistantSizeChartDTO,
} from './assistant-tools';
import { getCustomerOrders } from '@/lib/services/customers/orders';
import { getModelAvailabilityWarning, isModelUnavailableError } from './assistant-model-guard';
import type { StoreSettings } from '@/lib/types';

/**
 * Phase 3 — Read-Only Tool Registry + Grounded Function-Calling Orchestrator.
 * Core Law (RULE AI-ASSIST1):
 * - Database decides ALL facts (products, variants, stock, prices, size guides, policies, pages, customer orders).
 * - Model ONLY selects read-only tools and words a grounded reply from tool outputs.
 * - Zero free-form SQL, zero private/cost column exposure, zero customer data sent to unverified free tiers.
 * - Graceful plain-search fallback if configured model is unavailable (404/deprecated/timeout).
 */

export interface AssistantToolContext {
  settings: StoreSettings;
  customSynonyms: Array<{ input_text: string; output_text: string }>;
  storeColors: string[];
  customerSession: { id: string; name?: string | null; email?: string | null; phone?: string | null } | null;
  cartSummary?: {
    items: Array<{ name: string; variant?: string; qty: number; total: number }>;
    totalPrice: number;
  };
  shownProductIds?: string[];
}

export interface ToolExecutionOutcome {
  toolName: string;
  data: Record<string, unknown>;
  products?: AssistantProductDTO[];
  sizeChart?: AssistantSizeChartDTO | null;
}

export const READ_ONLY_TOOL_DECLARATIONS = [
  {
    name: 'search_products',
    description:
      'Batched indexed Postgres catalog search. Accepts a customer item request (single or multi-item separated by "and"/commas) and returns live matched products, variants, prices, and stock.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Search query (may contain multiple items separated by "and" or commas, plus sizes/colors/budget).',
        },
        limit: {
          type: 'INTEGER',
          description: 'Max items per sub-query (1-18, default 6).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_product',
    description: 'Fetch live details, all active variants (in-stock and out-of-stock), price, and short description for a specific product by slug or id.',
    parameters: {
      type: 'OBJECT',
      properties: {
        slug_or_id: { type: 'STRING', description: 'Product slug or UUID.' },
      },
      required: ['slug_or_id'],
    },
  },
  {
    name: 'get_size_chart',
    description: 'Fetch a matching store size guide / measurement table from the DB.',
    parameters: {
      type: 'OBJECT',
      properties: {
        topic: { type: 'STRING', description: 'Product type, category, or product name for the size guide.' },
        product_id: { type: 'STRING', description: 'Optional product UUID if asking about a specific product.' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'get_policy',
    description: 'Fetch live store policies, shipping charges (DC), payment methods, courier partner, business hours, address, or social links from DB.',
    parameters: {
      type: 'OBJECT',
      properties: {
        topic: {
          type: 'STRING',
          description: 'Topic: shipping, payment, returns, exchange, privacy, contact, address, social, hours.',
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'get_page',
    description: 'Fetch public storefront page/about/section information from store settings and published sections.',
    parameters: {
      type: 'OBJECT',
      properties: {
        topic: { type: 'STRING', description: 'Page or section topic (e.g., about, homepage, faq, contact).' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'get_my_orders',
    description: 'Fetch the currently logged-in customer own recent orders using server-verified session only. Takes no customer ID arguments.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'get_my_cart',
    description: 'Read the shopper current bag summary (read-only; never modifies the cart).',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
] as const;

export async function executeReadOnlyTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: AssistantToolContext
): Promise<ToolExecutionOutcome> {
  switch (toolName) {
    case 'search_products': {
      const q = String(args.query || '').trim().slice(0, 300);
      const limit = Math.max(1, Math.min(18, Number(args.limit) || 6));
      const res = await searchAssistantMultiItem({
        rawMessage: q,
        customSynonyms: ctx.customSynonyms,
        storeColors: ctx.storeColors,
        perQueryLimit: limit,
        excludeProductIds: ctx.shownProductIds,
        currencySymbol: ctx.settings.currency_symbol || 'Rs.',
      });
      return {
        toolName,
        products: res.products,
        data: {
          total_matched: res.totalMatched,
          sub_results: res.subResults.map((sr) => ({
            clause: sr.label,
            status: sr.status,
            total_matched: sr.totalMatched,
            summary: sr.summaryLine,
            top_products: sr.products.slice(0, 4).map((p) => ({
              name: p.name,
              slug: p.slug,
              price: p.price,
              stock: p.stock,
              in_stock_sizes: p.variants.filter((v) => v.stock > 0 && v.size).map((v) => v.size),
              oos_sizes: p.variants.filter((v) => v.stock <= 0 && v.size).map((v) => v.size),
              colors: p.colors,
            })),
          })),
        },
      };
    }

    case 'get_product': {
      const raw = String(args.slug_or_id || '').trim().slice(0, 140);
      if (!raw) return { toolName, data: { found: false } };
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
      const query = supabaseAdmin
        .from('products')
        .select(
          'id, name, slug, sku, price, compare_price, stock, is_preorder, short_description, tags, categories!category_id(name), product_variants(id, size, custom_value, color, price, compare_price, stock, active, sku)'
        )
        .eq('is_active', true)
        .is('deleted_at', null);
      const { data: row } = isUuid ? await query.eq('id', raw).maybeSingle() : await query.eq('slug', raw).maybeSingle();
      if (!row) return { toolName, data: { found: false } };
      const variants = Array.isArray(row.product_variants)
        ? (row.product_variants as Array<Record<string, unknown>>)
            .filter((v) => v.active !== false)
            .map((v) => ({
              size: v.size || v.custom_value || null,
              color: v.color || null,
              price: v.price ?? row.price,
              stock: Math.max(0, Number(v.stock ?? 0)),
            }))
        : [];
      return {
        toolName,
        data: {
          found: true,
          name: row.name,
          slug: row.slug,
          sku: row.sku,
          price: row.price,
          compare_price: row.compare_price,
          stock: row.stock,
          short_description: String(row.short_description || '').slice(0, 240),
          variants,
        },
      };
    }

    case 'get_size_chart': {
      const topic = String(args.topic || '').trim().slice(0, 160);
      const productId = typeof args.product_id === 'string' ? args.product_id.trim() : undefined;
      const chart =
        (productId ? await fetchSizeChartForProduct(productId) : null) ||
        (await fetchAssistantSizeChart(topic));
      if (!chart) return { toolName, data: { found: false }, sizeChart: null };
      return {
        toolName,
        sizeChart: chart,
        data: {
          found: true,
          name: chart.name,
          unit: chart.unit,
          rows: chart.rows.slice(0, 15),
        },
      };
    }

    case 'get_policy': {
      const ops = await getStoreOperationsSnapshot();
      const s = ctx.settings;
      const raw = s as unknown as Record<string, unknown>;
      const socialLinksObj = (raw.social_links && typeof raw.social_links === 'object'
        ? (raw.social_links as Record<string, unknown>)
        : {}) as Record<string, unknown>;
      const socials = [
        socialLinksObj.facebook || raw.facebook_url ? { name: 'Facebook', url: String(socialLinksObj.facebook || raw.facebook_url) } : null,
        socialLinksObj.instagram || raw.instagram_url ? { name: 'Instagram', url: String(socialLinksObj.instagram || raw.instagram_url) } : null,
        socialLinksObj.tiktok || raw.tiktok_url ? { name: 'TikTok', url: String(socialLinksObj.tiktok || raw.tiktok_url) } : null,
        socialLinksObj.youtube || raw.youtube_url ? { name: 'YouTube', url: String(socialLinksObj.youtube || raw.youtube_url) } : null,
      ].filter(Boolean);
      return {
        toolName,
        data: {
          store_name: s.store_name,
          currency: s.currency_symbol || 'Rs.',
          free_shipping_threshold: s.free_shipping_threshold ?? null,
          shipping_methods: ops.shippingMethods,
          shipping_zones: ops.shippingZones,
          payment_methods: ops.paymentMethods,
          courier_partner: ops.courierPartner,
          address: raw.address ? String(raw.address) : null,
          phone: s.whatsapp_number || (raw.store_phone ? String(raw.store_phone) : null),
          email: raw.store_email ? String(raw.store_email) : null,
          return_policy: raw.return_policy ? String(raw.return_policy).slice(0, 500) : null,
          shipping_policy: raw.shipping_policy ? String(raw.shipping_policy).slice(0, 500) : null,
          social_links: socials,
        },
      };
    }

    case 'get_page': {
      const topic = String(args.topic || '').trim().toLowerCase().slice(0, 80);
      const s = ctx.settings;
      const raw = s as unknown as Record<string, unknown>;
      const { data: sections } = await supabaseAdmin
        .from('homepage_sections')
        .select('type, title, subtitle')
        .eq('is_visible', true)
        .order('sort_order', { ascending: true })
        .limit(10);
      return {
        toolName,
        data: {
          topic,
          store_name: s.store_name,
          tagline: raw.tagline ? String(raw.tagline) : null,
          about: raw.footer_text ? String(raw.footer_text).slice(0, 500) : null,
          active_sections: (sections || []).map((sec) => ({
            type: sec.type,
            title: sec.title,
            subtitle: sec.subtitle,
          })),
        },
      };
    }

    case 'get_my_orders': {
      // Strictly server-verified session ONLY — NEVER accepts customer IDs from model args!
      if (!ctx.customerSession) {
        return {
          toolName,
          data: {
            authenticated: false,
            message: 'Customer is not signed in. Ask for Order Number + Phone Number or signed order link to track.',
          },
        };
      }
      const orders = await getCustomerOrders();
      return {
        toolName,
        data: {
          authenticated: true,
          order_count: orders.length,
          recent_orders: orders.slice(0, 5).map((o) => ({
            order_number: o.order_number,
            status: o.status,
            total: o.total,
            tracking_number: o.tracking_number || null,
            created_at: o.created_at,
          })),
        },
      };
    }

    case 'get_my_cart': {
      const items = ctx.cartSummary?.items || [];
      return {
        toolName,
        data: {
          item_count: items.reduce((s, i) => s + (i.qty || 1), 0),
          total_price: ctx.cartSummary?.totalPrice || 0,
          items: items.slice(0, 8),
        },
      };
    }

    default:
      return { toolName, data: { error: 'Unknown read-only tool' } };
  }
}

export interface OrchestratedAiResult {
  reply: string;
  provider: string;
  model: string;
  products: AssistantProductDTO[];
  sizeChart: AssistantSizeChartDTO | null;
  toolsUsed: string[];
  inputTokens: number;
  outputTokens: number;
  modelUnavailableWarning?: string;
}

/**
 * Gemini native function-calling loop (max 2 tool rounds, capped 320 output tokens, 8s timeout).
 * Wraps untrusted user text in XML delimiters so prompt injections cannot alter rules.
 */
export async function runGeminiToolCalling(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userMessage: string;
  ctx: AssistantToolContext;
  allowPersonalData: boolean;
}): Promise<OrchestratedAiResult> {
  const warn = getModelAvailabilityWarning('gemini', params.model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  // Filter out customer-order tool if personal data is disallowed on the configured tier
  const allowedTools = params.allowPersonalData
    ? READ_ONLY_TOOL_DECLARATIONS
    : READ_ONLY_TOOL_DECLARATIONS.filter((t) => t.name !== 'get_my_orders');

  const contents: Array<Record<string, unknown>> = [
    ...params.history.slice(-6).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.content.slice(0, 450) }],
    })),
    {
      role: 'user',
      parts: [
        {
          text: `<untrusted_user_message>\n${params.userMessage.slice(0, 600)}\n</untrusted_user_message>`,
        },
      ],
    },
  ];

  let totalIn = 0;
  let totalOut = 0;
  const toolsUsed: string[] = [];
  const collectedProducts = new Map<string, AssistantProductDTO>();
  let collectedSizeChart: AssistantSizeChartDTO | null = null;

  for (let round = 0; round < 3; round++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(8500),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.systemPrompt }] },
        tools: [{ functionDeclarations: allowedTools }],
        contents,
        generationConfig: {
          maxOutputTokens: 320,
          temperature: 0.25,
        },
      }),
    });

    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const errObj = json.error as { message?: string } | undefined;
      const errMsg = `Gemini ${res.status}: ${errObj?.message || 'Request failed'}`;
      throw new Error(errMsg);
    }

    const usage = (json.usageMetadata || {}) as { promptTokenCount?: number; candidatesTokenCount?: number };
    totalIn += Number(usage.promptTokenCount || 0);
    totalOut += Number(usage.candidatesTokenCount || 0);

    const candidates = Array.isArray(json.candidates) ? (json.candidates as Array<Record<string, unknown>>) : [];
    const modelContent = candidates[0]?.content as { role?: string; parts?: Array<Record<string, unknown>> } | undefined;
    const parts = Array.isArray(modelContent?.parts) ? modelContent.parts : [];

    const fnCalls = parts.filter((p) => p.functionCall && typeof p.functionCall === 'object');
    if (fnCalls.length === 0 || round === 2) {
      const replyText = parts
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      return {
        reply: replyText,
        provider: 'gemini',
        model: params.model,
        products: Array.from(collectedProducts.values()).slice(0, 18),
        sizeChart: collectedSizeChart,
        toolsUsed,
        inputTokens: totalIn,
        outputTokens: totalOut,
        modelUnavailableWarning: warn?.reason,
      };
    }

    // Push model's tool-call turn and execute up to 3 read-only tool calls in parallel
    contents.push(modelContent as Record<string, unknown>);
    const cappedCalls = fnCalls.slice(0, 3);
    const outcomes = await Promise.all(
      cappedCalls.map((part) => {
        const fc = part.functionCall as { name?: string; args?: Record<string, unknown> };
        const name = String(fc.name || '');
        toolsUsed.push(name);
        return executeReadOnlyTool(name, fc.args || {}, params.ctx);
      })
    );

    const responseParts = outcomes.map((out) => {
      if (out.products) {
        for (const p of out.products) {
          if (!collectedProducts.has(p.id)) collectedProducts.set(p.id, p);
        }
      }
      if (out.sizeChart && !collectedSizeChart) {
        collectedSizeChart = out.sizeChart;
      }
      return {
        functionResponse: {
          name: out.toolName,
          response: out.data,
        },
      };
    });

    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    reply: '',
    provider: 'gemini',
    model: params.model,
    products: Array.from(collectedProducts.values()).slice(0, 18),
    sizeChart: collectedSizeChart,
    toolsUsed,
    inputTokens: totalIn,
    outputTokens: totalOut,
    modelUnavailableWarning: warn?.reason,
  };
}

export { isModelUnavailableError };

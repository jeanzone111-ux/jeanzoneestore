'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { StoreSettings, Product, ProductVariant } from '@/lib/types';
import { resolveAssistantConfig } from '@/lib/ai/assistant-defaults';
import type {
  AssistantProductDTO,
  AssistantSizeChartDTO,
  AssistantOrderDTO,
} from '@/lib/ai/assistant-tools';
import { useCartStore } from '@/lib/store/cartStore';
import { cleanWhatsAppPhone } from '@/lib/utils/whatsapp';
import { getPresetImageUrl } from '@/lib/utils/imageUrl';
import { sortBySizeLabel } from '@/lib/utils/sortVariantSizes';
import { flyToCart } from '@/lib/utils/flyAnimation';
import ColorSwatchDot from '@/components/common/ColorSwatchDot';
import {
  Sparkles,
  ShoppingCart,
  Send,
  X,
  Loader2,
  RefreshCw,
  MessageCircle,
  Ruler,
  Plus,
  Minus,
  Trash2,
  WhatsAppIcon,
} from '@/components/common/Icons';
import { Maximize2, Minimize2, ThumbsUp, ThumbsDown, Globe } from 'lucide-react';
import { toast } from 'sonner';

interface ChatMessage {
  id: string;
  serverMessageId?: string | null;
  role: 'user' | 'assistant';
  content: string;
  products?: AssistantProductDTO[];
  remainingCount?: number;
  shopFilterUrl?: string | null;
  sizeChart?: AssistantSizeChartDTO | null;
  trackedOrder?: AssistantOrderDTO | null;
  trackPageUrl?: string | null;
  socialLinks?: Array<{ label: string; url: string }>;
  quickReplies?: string[];
  whatsappHandoff?: string | null;
  webSearchUsed?: boolean;
  webSources?: Array<{ title: string; url: string }>;
  webSourceUrl?: string | null;
  webSourceTitle?: string | null;
  webSearchSuggestionsHtml?: string | null;
  feedback?: 'up' | 'down' | null;
}

interface ShopAssistantWidgetProps {
  settings: StoreSettings;
}

const STORAGE_KEY = 'store_ai_assistant_v1';
const NUDGE_DISMISSED_KEY = 'store_ai_nudge_seen_v1';

function getOrCreateVisitorId(): string {
  try {
    let id = localStorage.getItem('store_ai_visitor_id');
    if (!id) {
      id = `v_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem('store_ai_visitor_id', id);
    }
    return id;
  } catch {
    return 'v_anon';
  }
}

function readInitialAssistantState(cfg: ReturnType<typeof resolveAssistantConfig>): {
  messages: ChatMessage[];
  sessionId: string | null;
  memory: Record<string, string>;
} {
  const defaultWelcome: ChatMessage[] = [
    {
      id: 'welcome',
      role: 'assistant',
      content: cfg.greeting,
      quickReplies: cfg.quick_buttons,
    },
  ];
  if (typeof window === 'undefined') {
    return { messages: defaultWelcome, sessionId: null, memory: {} };
  }
  const ttlMs = (cfg.session_ttl_minutes ?? 30) * 60_000;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      const lastAt = typeof parsed.lastActivityAt === 'number' ? parsed.lastActivityAt : 0;
      const isExpired = ttlMs > 0 && lastAt > 0 && Date.now() - lastAt > ttlMs;
      if (!isExpired && Array.isArray(parsed.messages) && parsed.messages.length > 0) {
        return {
          messages: parsed.messages,
          sessionId: parsed.sessionId || null,
          memory: parsed.memory && typeof parsed.memory === 'object' ? parsed.memory : {},
        };
      }
      if (isExpired) {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
  return { messages: defaultWelcome, sessionId: null, memory: {} };
}

export default function ShopAssistantWidget({ settings }: ShopAssistantWidgetProps) {
  const pathname = usePathname();
  const cfg = resolveAssistantConfig(settings);
  const currency = settings.currency_symbol || 'Rs.';

  const cartItems = useCartStore((s) => s.items);
  const totalCartItems = useCartStore((s) => s.totalItems());
  const totalCartPrice = useCartStore((s) => s.totalPrice());
  const addItem = useCartStore((s) => s.addItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const removeItem = useCartStore((s) => s.removeItem);

  const [initialChat] = useState(() => readInitialAssistantState(cfg));
  const [open, setOpen] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [showMiniCart, setShowMiniCart] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => initialChat.messages);
  const [sessionId, setSessionId] = useState<string | null>(() => initialChat.sessionId);
  const [sessionMemory, setSessionMemory] = useState<Record<string, string>>(() => initialChat.memory);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lang, setLang] = useState<'auto' | 'roman' | 'urdu' | 'en'>('auto');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [loadingMoreMsgId, setLoadingMoreMsgId] = useState<string | null>(null);
  const [cartBump, setCartBump] = useState(false);
  const [imgFallbackIds, setImgFallbackIds] = useState<Record<string, boolean>>({});
  const [dislikePromptMsgId, setDislikePromptMsgId] = useState<string | null>(null);
  const [sessionRated, setSessionRated] = useState<'up' | 'down' | 'dismissed' | null>(null);
  const [showNudge, setShowNudge] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobileSheetHeight, setMobileSheetHeight] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Native mobile keyboard + visualViewport height tracking (prevents keyboard overlap & clipping on iOS/Android)
  useEffect(() => {
    const syncViewport = () => {
      const mobile = window.innerWidth < 768;
      setIsMobileViewport(mobile);
      if (mobile && open) {
        const vv = window.visualViewport;
        const h = vv ? Math.round(vv.height) : window.innerHeight;
        setMobileSheetHeight(Math.max(320, Math.min(h - 12, Math.round(window.innerHeight * 0.92))));
      } else {
        setMobileSheetHeight(null);
      }
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
    };
  }, [open]);

  // Check idle session expiry cleanly when shopper opens the popup (event-driven, zero cascading effect renders)
  const handleOpenWidget = useCallback(() => {
    const ttlMs = (cfg.session_ttl_minutes ?? 30) * 60_000;
    if (ttlMs > 0) {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          const lastAt = typeof parsed.lastActivityAt === 'number' ? parsed.lastActivityAt : 0;
          if (lastAt > 0 && Date.now() - lastAt > ttlMs) {
            localStorage.removeItem(STORAGE_KEY);
            setSessionId(null);
            setSessionMemory({});
            setVisibleCounts({});
            setMessages([
              {
                id: `welcome_${Date.now()}`,
                role: 'assistant',
                content: cfg.greeting,
                quickReplies: cfg.quick_buttons,
              },
            ]);
          }
        }
      } catch {
        // ignore
      }
    }
    setOpen(true);
  }, [cfg.session_ttl_minutes, cfg.greeting, cfg.quick_buttons]);

  // Persist history on change with lastActivityAt timestamp
  useEffect(() => {
    if (messages.length === 0) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          sessionId,
          memory: sessionMemory,
          messages: messages.slice(-24),
          lastActivityAt: Date.now(),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [messages, sessionId, sessionMemory]);

  // Optional proactive nudge (once per visit, dismissible)
  useEffect(() => {
    if (!cfg.proactive_nudge_enabled || open) return;
    try {
      if (sessionStorage.getItem(NUDGE_DISMISSED_KEY)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      setShowNudge(true);
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [cfg.proactive_nudge_enabled, open]);

  // Lock background page scroll on mobile/tablet or fullscreen so swiping inside chat never scrolls the page underneath
  useEffect(() => {
    if (!open || (!isMobileViewport && !fullScreen)) return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehaviorY = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehaviorY = prevOverscroll;
    };
  }, [open, isMobileViewport, fullScreen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  const dismissNudge = () => {
    setShowNudge(false);
    try {
      sessionStorage.setItem(NUDGE_DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
  };

  const sendMessage = useCallback(
    async (
      text: string,
      opts?: {
        afterAddProductId?: string;
        afterAddSize?: string;
        sizeChartProductId?: string;
        focusCurrentProduct?: boolean;
        silentUserBubble?: boolean;
        appendToMsgId?: string;
      }
    ) => {
      const trimmed = text.trim();
      if (!trimmed || loading) return;

      // 0ms Client-Side "More" / "Aur" Expand: if the latest product batch still has preloaded unshown cards, expand instantly with ZERO API call!
      if (
        !opts?.afterAddProductId &&
        !opts?.sizeChartProductId &&
        !opts?.focusCurrentProduct &&
        !opts?.appendToMsgId &&
        /^\s*(more|aur|or|mazeed|next|aur\s*dikhao|or\s*dikhao|show\s*more|load\s*more)\s*[!?.]*$/i.test(trimmed)
      ) {
        const lastWithProds = [...messages].reverse().find((m) => m.role === 'assistant' && m.products && m.products.length > 0);
        if (lastWithProds && lastWithProds.products) {
          const curVis = visibleCounts[lastWithProds.id] ?? 3;
          if (curVis < lastWithProds.products.length) {
            setVisibleCounts((prev) => ({ ...prev, [lastWithProds.id]: curVis + 3 }));
            setInput('');
            setShowMiniCart(false);
            return;
          }
        }
      }

      if (opts?.appendToMsgId) {
        setLoadingMoreMsgId(opts.appendToMsgId);
      }

      setShowMiniCart(false);
      if (!opts?.silentUserBubble) {
        const userMsg: ChatMessage = {
          id: `u_${Date.now()}`,
          role: 'user',
          content: trimmed,
        };
        setMessages((prev) => [...prev, userMsg]);
      }
      setInput('');
      setLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const historyPayload = messages.slice(-14).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        const shownProductIds = messages
          .flatMap((m) => (m.products || []).map((p) => p.id))
          .slice(-60);

        const cartSummary = {
          items: cartItems.slice(0, 8).map((i) => ({
            name: i.product.name,
            variant: [i.selected_variant?.size, i.selected_variant?.color].filter(Boolean).join(' / ') || undefined,
            qty: i.quantity,
            total: i.total,
          })),
          totalItems: totalCartItems,
          totalPrice: totalCartPrice,
        };

        // Read this browser's own recently viewed & recent searches (zero cross-user data)
        let recentlyViewed: string[] = [];
        let recentSearches: string[] = [];
        try {
          const rvRaw = localStorage.getItem('recently_viewed_products') || localStorage.getItem('recentlyViewed');
          if (rvRaw) {
            const parsed = JSON.parse(rvRaw);
            if (Array.isArray(parsed)) {
              recentlyViewed = parsed
                .map((x: unknown) => (typeof x === 'string' ? x : (x as { name?: string })?.name || ''))
                .filter(Boolean)
                .slice(0, 4);
            }
          }
          const rsRaw = localStorage.getItem('recent_searches') || localStorage.getItem('store_recent_searches');
          if (rsRaw) {
            const parsed = JSON.parse(rsRaw);
            if (Array.isArray(parsed)) {
              recentSearches = parsed.filter((s: unknown): s is string => typeof s === 'string').slice(0, 3);
            }
          }
        } catch {
          // ignore
        }

        // Capture full live page context in 0ms (tab/category/collection/reviews/product + saved page bio/description)
        const fullSearch = typeof window !== 'undefined' ? window.location.search : '';
        const params = new URLSearchParams(fullSearch);
        const catSlug = params.get('category') || (pathname?.startsWith('/category/') ? pathname.replace('/category/', '') : '') || '';
        const colSlug = params.get('collection') || (pathname?.startsWith('/collections/') ? pathname.replace('/collections/', '') : '') || '';
        const searchQ = params.get('search') || '';
        const pageType = pathname?.startsWith('/product/')
          ? 'product'
          : catSlug
          ? 'category'
          : colSlug
          ? 'collection'
          : pathname?.startsWith('/reviews')
          ? 'reviews'
          : pathname?.startsWith('/shop')
          ? 'shop'
          : pathname?.startsWith('/checkout')
          ? 'checkout'
          : pathname === '/'
          ? 'home'
          : 'other';
        const pageHeading =
          typeof document !== 'undefined'
            ? (document.querySelector('main h1, h1')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120)
            : '';
        const pageDescription =
          typeof document !== 'undefined'
            ? (
                document.querySelector('meta[name="description"]')?.getAttribute('content') ||
                document.querySelector('main p')?.textContent ||
                ''
              )
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 260)
            : '';

        const res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            history: historyPayload,
            shownProductIds,
            clientMemory: sessionMemory,
            recentlyViewed,
            recentSearches,
            cartSummary,
            sizeChartProductId: opts?.sizeChartProductId,
            focusCurrentProduct: opts?.focusCurrentProduct,
            visitorId: getOrCreateVisitorId(),
            sessionId,
            pagePath: `${pathname || '/'}${fullSearch}`,
            pageContext: {
              pageType,
              categorySlug: catSlug || undefined,
              collectionSlug: colSlug || undefined,
              searchQuery: searchQ || undefined,
              pageHeading: pageHeading || undefined,
              pageDescription: pageDescription || undefined,
            },
            language: lang,
            afterAddProductId: opts?.afterAddProductId,
            afterAddSize: opts?.afterAddSize,
            loadMoreOnly: Boolean(opts?.appendToMsgId),
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Assistant unavailable');
        }

        if (data.sessionId) setSessionId(data.sessionId);
        if (data.memory && typeof data.memory === 'object' && !opts?.appendToMsgId) {
          setSessionMemory(data.memory);
        }

        // Pure Load More Pagination: ALWAYS handle inside this branch (never emit a duplicate AI reply, hide button when exhausted!)
        if (opts?.appendToMsgId) {
          const targetId = opts.appendToMsgId;
          const incoming = Array.isArray(data.products) ? (data.products as AssistantProductDTO[]) : [];
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== targetId) return m;
              const existingIds = new Set((m.products || []).map((p) => p.id));
              const fresh = incoming.filter((p) => !existingIds.has(p.id));
              const mergedProds = [...(m.products || []), ...fresh];
              const nextRem =
                fresh.length === 0
                  ? 0
                  : typeof data.remainingCount === 'number'
                  ? data.remainingCount
                  : 0;
              return { ...m, products: mergedProds, remainingCount: nextRem };
            })
          );
          if (incoming.length > 0) {
            setVisibleCounts((prev) => ({ ...prev, [targetId]: (prev[targetId] ?? 3) + incoming.length }));
          }
          return;
        }

        const aiMsg: ChatMessage = {
          id: `a_${Date.now()}`,
          serverMessageId: data.messageId || null,
          role: 'assistant',
          content: data.reply || 'Kya main kisi aur cheez mein madad karun?',
          products: Array.isArray(data.products) ? data.products : [],
          remainingCount: typeof data.remainingCount === 'number' ? data.remainingCount : 0,
          shopFilterUrl: data.shopFilterUrl || null,
          sizeChart: data.sizeChart || null,
          trackedOrder: data.trackedOrder || null,
          trackPageUrl: data.trackPageUrl || data.trackedOrder?.track_url || null,
          socialLinks: Array.isArray(data.socialLinks) ? data.socialLinks : [],
          quickReplies: Array.isArray(data.quickReplies) ? data.quickReplies : [],
          whatsappHandoff: data.whatsappHandoff || null,
          webSearchUsed: Boolean(data.webSearchUsed),
          webSources: Array.isArray(data.webSources) ? data.webSources : [],
          webSourceUrl: data.webSourceUrl || null,
          webSourceTitle: data.webSourceTitle || null,
          webSearchSuggestionsHtml: data.webSearchSuggestionsHtml || null,
        };
        setMessages((prev) => [...prev, aiMsg]);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        const phone = cleanWhatsAppPhone(settings.whatsapp_number || '');
        const fallbackWa = phone
          ? `https://wa.me/${phone}?text=${encodeURIComponent(cfg.whatsapp_handoff_message)}`
          : null;
        setMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'assistant',
            content:
              'Maaf kijiye, abhi connection mein thora masla aa gaya. Aap dobara try kar sakte hain ya seedha WhatsApp par baat karein.',
            whatsappHandoff: fallbackWa,
            quickReplies: ['Try again', 'Insaan se baat'],
          },
        ]);
      } finally {
        setLoading(false);
        setLoadingMoreMsgId(null);
        abortRef.current = null;
      }
    },
    [loading, messages, visibleCounts, sessionId, sessionMemory, cartItems, totalCartItems, totalCartPrice, pathname, lang, settings.whatsapp_number, cfg.whatsapp_handoff_message]
  );

  const handleStop = () => {
    abortRef.current?.abort();
    setLoading(false);
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setLoading(false);
    setSessionId(null);
    setSessionMemory({});
    setShowMiniCart(false);
    setMessages([
      {
        id: `welcome_${Date.now()}`,
        role: 'assistant',
        content: cfg.greeting,
        quickReplies: cfg.quick_buttons,
      },
    ]);
  };

  const handleAddProductToCart = (prod: AssistantProductDTO, sourceEl?: HTMLElement | null) => {
    const firstInStock = prod.variants.find((v) => v.stock > 0) || prod.variants[0];
    const chosenVariantId =
      selectedVariants[prod.id] ||
      (prod.recommended_variant_id &&
      prod.variants.some((v) => v.id === prod.recommended_variant_id && v.stock > 0)
        ? prod.recommended_variant_id
        : firstInStock?.id);
    const variantDto = prod.variants.find((v) => v.id === chosenVariantId) || firstInStock;

    if (variantDto && variantDto.stock <= 0 && !prod.is_preorder) {
      toast.error(lang === 'urdu' ? 'یہ ویریئنٹ اسٹاک میں نہیں ہے' : 'Selected variation is out of stock');
      return;
    }

    const cartProduct = {
      id: prod.id,
      name: prod.name,
      slug: prod.slug,
      price: prod.price,
      compare_at_price: prod.compare_at_price ?? undefined,
      stock: prod.stock,
      is_preorder: prod.is_preorder,
      images: prod.image_url ? [{ url: prod.image_url, is_primary: true }] : [],
    } as unknown as Product;

    const cartVariant = variantDto
      ? ({
          id: variantDto.id,
          product_id: prod.id,
          size: variantDto.size ?? undefined,
          color: variantDto.color ?? undefined,
          price: variantDto.price,
          compare_at_price: variantDto.compare_at_price ?? undefined,
          stock: variantDto.stock,
          active: true,
          image_url: variantDto.image_url ?? undefined,
        } as unknown as ProductVariant)
      : undefined;

    const ok = addItem(cartProduct, cartVariant, [], 1);
    if (!ok) {
      toast.error('Maximum available stock already in cart');
      return;
    }

    // Reuse store's universal flyToCart animation targeting the AI Assistant's own header Bag icon!
    const flyImg = variantDto?.image_url || prod.image_url;
    if (sourceEl && flyImg) {
      try {
        flyToCart(sourceEl, getPresetImageUrl(flyImg, 'card'), 'ai-assistant-cart-icon');
      } catch {
        // graceful fallback
      }
    }
    setCartBump(true);
    setTimeout(() => setCartBump(false), 550);

    const varLabel = [variantDto?.size, variantDto?.color].filter(Boolean).join(' / ');
    toast.success(
      lang === 'urdu'
        ? `${prod.name} بیگ میں شامل ہو گیا!`
        : `Added ${prod.name}${varLabel ? ` (${varLabel})` : ''} to bag!`
    );
    if (sessionId) {
      fetch('/api/assistant/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'add_to_cart', sessionId, visitorId: getOrCreateVisitorId() }),
      }).catch(() => {});
    }

    // Gently suggest 1 strictly same-gender, same-category, same-size, non-repeated item
    sendMessage(`Added ${prod.name} (${variantDto?.size || 'standard'}) to cart`, {
      afterAddProductId: prod.id,
      afterAddSize: variantDto?.size || undefined,
      silentUserBubble: true,
    });
  };

  const handleFeedback = (msg: ChatMessage, val: 'up' | 'down', note?: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, feedback: val } : m))
    );
    if (val === 'down' && !note) {
      setDislikePromptMsgId(msg.id);
    } else {
      setDislikePromptMsgId(null);
      if (val === 'up' || note) {
        toast.success(lang === 'urdu' ? 'فیڈبیک کا شکریہ!' : 'Thanks for your feedback!');
      }
    }
    if (msg.serverMessageId || sessionId) {
      fetch('/api/assistant/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'feedback',
          messageId: msg.serverMessageId,
          sessionId: sessionId || undefined,
          visitorId: getOrCreateVisitorId(),
          feedback: val,
          ...(note ? { note } : {}),
        }),
      }).catch(() => {});
    }
  };

  const handleSessionRate = (val: 'up' | 'down') => {
    setSessionRated(val);
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && m.id !== 'welcome');
    if (lastAssistant) {
      handleFeedback(lastAssistant, val);
    } else {
      toast.success(lang === 'urdu' ? 'ریٹنگ کا شکریہ!' : 'Thanks for rating our assistant!');
      if (sessionId) {
        fetch('/api/assistant/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'feedback', sessionId, visitorId: getOrCreateVisitorId(), feedback: val }),
        }).catch(() => {});
      }
    }
  };

  // Hide on checkout/cart/admin
  if (
    !pathname ||
    pathname.startsWith('/cart') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/admin')
  ) {
    return null;
  }

  const accent = cfg.accent_color || 'var(--btn-primary-bg, var(--color-primary, #e94560))';
  const radiusClass =
    cfg.corner_style === 'sharp'
      ? 'rounded-xl'
      : cfg.corner_style === 'pill'
      ? 'rounded-3xl'
      : 'rounded-2xl';
  const btnRadius =
    cfg.corner_style === 'sharp'
      ? 'rounded-lg'
      : cfg.corner_style === 'pill'
      ? 'rounded-full'
      : 'rounded-xl';

  const isLeft = cfg.launcher_position === 'left';
  // Never hide behind mobile sticky "View Bag" cart bar: auto-lift +66px on mobile when cart has items!
  const launcherBottomPx = isMobileViewport
    ? cfg.launcher_offset_mobile_px + (totalCartItems > 0 ? 66 : 0)
    : cfg.launcher_offset_desktop_px;
  const launcherSideStyle: React.CSSProperties = isLeft
    ? { bottom: `${launcherBottomPx}px`, left: `${cfg.launcher_horizontal_px}px` }
    : { bottom: `${launcherBottomPx}px`, right: `${cfg.launcher_horizontal_px}px` };
  const langLabel =
    lang === 'auto' ? 'Auto' : lang === 'roman' ? 'Roman' : lang === 'urdu' ? 'اردو' : 'EN';

  return (
    <>
      {/* Proactive Nudge Bubble (once per visit, dismissible) */}
      {!open && showNudge && (
        <div
          style={{
            bottom: `${launcherBottomPx + 54}px`,
            ...(isLeft ? { left: `${cfg.launcher_horizontal_px}px` } : { right: `${cfg.launcher_horizontal_px}px` }),
          }}
          className="keyboard-hide fixed z-[68] max-w-[250px] bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-700 rounded-2xl p-3 shadow-xl animate-in fade-in zoom-in-95 duration-200"
        >
          <button
            type="button"
            onClick={dismissNudge}
            aria-label="Dismiss message"
            className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-gray-800 text-white flex items-center justify-center shadow-xs cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              dismissNudge();
              handleOpenWidget();
            }}
            className="text-left text-[13px] font-semibold text-gray-800 dark:text-gray-200 leading-snug cursor-pointer"
          >
            {cfg.proactive_nudge_text}
          </button>
        </div>
      )}

      {/* Floating Launcher Pill (always above mobile sticky View Bag bar & configurable from Admin Look tab) */}
      {!open && (
        <button
          type="button"
          onClick={() => {
            dismissNudge();
            handleOpenWidget();
          }}
          aria-label={`Open ${cfg.name}`}
          style={{ backgroundColor: accent, ...launcherSideStyle }}
          className="keyboard-hide fixed z-[68] inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-white text-[13px] font-extrabold shadow-[0_10px_28px_rgba(0,0,0,0.24)] hover:brightness-105 active:scale-95 transition-all cursor-pointer"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">{cfg.launcher_label}</span>
          <span className="sm:hidden">AI Help</span>
        </button>
      )}

      {/* Chat Overlay: Mobile Native Bottom Sheet (visualViewport keyboard-safe) / Desktop Popup or Fullscreen */}
      {open && (
        <div
          className={`fixed inset-0 z-[9990] flex overscroll-contain ${
            fullScreen
              ? 'items-center justify-center p-0 md:p-4 bg-black/50'
              : `items-end ${isLeft ? 'md:justify-start' : 'md:justify-end'} bg-black/35 md:bg-transparent md:pointer-events-none`
          }`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            style={
              isMobileViewport && !fullScreen && mobileSheetHeight
                ? { height: `${mobileSheetHeight}px` }
                : undefined
            }
            className={`pointer-events-auto flex flex-col bg-white dark:bg-[#131325] border border-gray-200/90 dark:border-gray-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 ${
              fullScreen
                ? 'w-full h-full md:max-w-4xl md:h-[88vh] md:rounded-2xl'
                : `w-full h-[88dvh] rounded-t-3xl md:h-[620px] md:w-[420px] md:m-5 ${radiusClass}`
            }`}
          >
            {/* Modern Clean Header: Full Store Name + Online on left; Bag + Close only on right (zero clutter/cut-off) */}
            <div
              className="px-3.5 sm:px-4 py-3 text-white flex items-center justify-between gap-2.5 shrink-0"
              style={{ backgroundColor: accent }}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {cfg.avatar_url ? (
                  <img
                    src={cfg.avatar_url}
                    alt={cfg.name}
                    className="w-9 h-9 rounded-full object-cover bg-white p-0.5 shrink-0 shadow-xs"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-extrabold truncate leading-tight tracking-tight">{cfg.name}</div>
                  <div className="text-[11.5px] text-white/95 flex items-center gap-1.5 leading-none mt-0.5 whitespace-nowrap">
                    <span className="w-2 h-2 rounded-full bg-emerald-300 inline-block shrink-0" />
                    <span className="font-semibold">Online</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  id="ai-assistant-cart-icon"
                  type="button"
                  onClick={() => setShowMiniCart((v) => !v)}
                  title="Open Shopping Bag"
                  aria-label="Open shopping bag"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 active:scale-95 text-[12px] font-extrabold cursor-pointer transition-all duration-200 ${
                    cartBump ? 'scale-125 bg-white/35' : ''
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'urdu' ? 'بیگ' : 'Bag'}</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-white text-[10.5px] font-black leading-none" style={{ color: accent }}>
                    {totalCartItems}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullScreen((f) => !f)}
                  title={fullScreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
                  aria-label={fullScreen ? 'Exit fullscreen' : 'Expand fullscreen'}
                  className="hidden md:inline-flex p-2 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 transition-all cursor-pointer"
                >
                  {fullScreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Close Assistant"
                  aria-label="Close chat"
                  className="p-2 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Self-Explanatory Sub-Toolbar: Clear Language Switcher & New Chat button */}
            <div className="px-3.5 py-1.5 bg-white dark:bg-[#16162a] border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 shrink-0">
              {cfg.allow_customer_language_switch ? (
                <button
                  type="button"
                  onClick={() => {
                    const order: Array<'auto' | 'roman' | 'urdu' | 'en'> = ['auto', 'roman', 'urdu', 'en'];
                    setLang(order[(order.indexOf(lang) + 1) % order.length]);
                  }}
                  title="Tap to switch language (Auto / Roman Urdu / اردو / English)"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100/90 hover:bg-gray-200/80 dark:bg-white/10 dark:hover:bg-white/15 text-[12px] font-bold text-gray-700 dark:text-gray-200 active:scale-95 transition-all cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-gray-500 dark:text-gray-300 shrink-0" />
                  <span>{lang === 'urdu' ? 'زبان:' : 'Language:'}</span>
                  <span className="font-extrabold" style={{ color: accent }}>{langLabel}</span>
                </button>
              ) : (
                <span className="text-[11.5px] font-semibold text-gray-400">AI Shopping Assistant</span>
              )}

              <button
                type="button"
                onClick={handleNewChat}
                title="Clear conversation and start fresh"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100/90 hover:bg-gray-200/80 dark:bg-white/10 dark:hover:bg-white/15 text-[12px] font-bold text-gray-700 dark:text-gray-200 active:scale-95 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-gray-500 dark:text-gray-300 shrink-0" />
                <span>{lang === 'urdu' ? 'نئی چیٹ' : 'New Chat'}</span>
              </button>
            </div>

            {/* Live Open-Product Context Bar (automatically detects current /product/<slug> page!) */}
            {!showMiniCart && pathname?.startsWith('/product/') && (
              <div className="px-3 py-2 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-800/40 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0 flex-1">
                  <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 block leading-none">
                    Viewing This Product
                  </span>
                  <span className="text-[11px] font-bold text-gray-800 dark:text-gray-100 truncate block mt-0.5 capitalize">
                    {decodeURIComponent(pathname.replace('/product/', '')).replace(/-/g, ' ')}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      sendMessage('Is product ki price, available sizes aur details batayein', {
                        focusCurrentProduct: true,
                      })
                    }
                    style={{ backgroundColor: accent }}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold text-white cursor-pointer"
                  >
                    Ask About This
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMessage('Size chart for this product')}
                    className="px-2 py-1 rounded-lg text-[10px] font-bold bg-white dark:bg-[#16162a] border border-amber-300/70 text-gray-700 dark:text-gray-200 cursor-pointer"
                  >
                    Size Chart
                  </button>
                </div>
              </div>
            )}

            {/* Live Context Banner for Category / Collection / Reviews pages (when not on PDP) */}
            {!showMiniCart && !pathname?.startsWith('/product/') && typeof window !== 'undefined' && (() => {
              const sp = new URLSearchParams(window.location.search);
              const cat = sp.get('category');
              const col = sp.get('collection') || (pathname?.startsWith('/collections/') ? pathname.replace('/collections/', '') : null);
              const isReviews = pathname?.startsWith('/reviews');
              if (!cat && !col && !isReviews) return null;
              const label = cat
                ? decodeURIComponent(cat).replace(/-/g, ' ')
                : col
                ? decodeURIComponent(col).replace(/-/g, ' ')
                : 'Customer Reviews';
              const tag = cat ? 'Browsing Category' : col ? 'Browsing Collection' : 'Viewing Page';
              const prompt = isReviews
                ? 'Review kaise submit karoon aur top rated products dikhayein?'
                : `${label} mein best in-stock options dikhayein`;
              return (
                <div className="px-3 py-2 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-800/40 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0 flex-1">
                    <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300 block leading-none">
                      {tag}
                    </span>
                    <span className="text-[11px] font-bold text-gray-800 dark:text-gray-100 truncate block mt-0.5 capitalize">
                      {label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    style={{ backgroundColor: accent }}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold text-white cursor-pointer shrink-0"
                  >
                    {isReviews ? 'Ask Reviews' : 'Suggest Here'}
                  </button>
                </div>
              );
            })()}

            {/* Active Memory Filter Pills Strip (Shopify-Plus UX: shopper sees & can clear any remembered filter in 1 tap!) */}
            {!showMiniCart && (() => {
              const activeFilterKeys = (['audience', 'size', 'color', 'itemType'] as const).filter(
                (k) => Boolean(sessionMemory[k])
              );
              if (activeFilterKeys.length === 0) return null;
              return (
                <div className="px-3 py-1.5 bg-white dark:bg-[#16162a] border-b border-gray-100 dark:border-gray-800 flex items-center gap-1.5 overflow-x-auto scrollbar-hide shrink-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 shrink-0">
                    Filters:
                  </span>
                  {activeFilterKeys.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setSessionMemory((prev) => {
                          const next = { ...prev };
                          delete next[k];
                          return next;
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 hover:bg-red-50 hover:text-red-600 dark:bg-white/10 text-[11px] font-bold text-gray-700 dark:text-gray-200 capitalize shrink-0 cursor-pointer transition-colors"
                      title={`Remove ${k} filter`}
                    >
                      <span>{sessionMemory[k]}</span>
                      <X className="w-2.5 h-2.5" />
                    </button>
                  ))}
                  {activeFilterKeys.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setSessionMemory({})}
                      className="ml-auto text-[10.5px] font-bold text-gray-400 hover:text-red-500 shrink-0 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Mini Cart Panel inside Chat */}
            {showMiniCart ? (
              <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-3 bg-gray-50 dark:bg-[#0f0f1b]">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-gray-900 dark:text-white">
                    {lang === 'urdu' ? `آپ کا کارٹ (${totalCartItems})` : `Your Cart (${totalCartItems})`}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowMiniCart(false)}
                    className="text-xs font-bold text-gray-500 hover:text-gray-900 cursor-pointer"
                  >
                    {lang === 'urdu' ? 'چیٹ پر واپس ←' : '← Back to Chat'}
                  </button>
                </div>
                {cartItems.length === 0 ? (
                  <div className="py-12 text-center text-xs text-gray-400">
                    {lang === 'urdu'
                      ? 'آپ کا کارٹ خالی ہے — چیٹ سے کوئی آئٹم شامل کریں!'
                      : 'Your cart is empty. Pick an item from chat to add!'}
                  </div>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      {cartItems.map((item) => {
                        const thumb =
                          item.selected_variant?.image_url ||
                          item.product.images?.[0]?.url ||
                          '';
                        return (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 flex items-center gap-2.5 shadow-2xs"
                          >
                            <Link
                              href={`/product/${item.product.slug}`}
                              onClick={() => setOpen(false)}
                              className="relative w-13 h-13 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 shrink-0 border border-gray-200/70"
                            >
                              {thumb ? (
                                <Image
                                  src={getPresetImageUrl(thumb, 'card')}
                                  alt={item.product.name}
                                  fill
                                  unoptimized
                                  sizes="52px"
                                  className="object-cover"
                                />
                              ) : null}
                            </Link>
                            <div className="min-w-0 flex-1 space-y-1">
                              <Link
                                href={`/product/${item.product.slug}`}
                                onClick={() => setOpen(false)}
                                className="text-xs font-bold text-gray-900 dark:text-white line-clamp-1 hover:underline block"
                              >
                                {item.product.name}
                              </Link>
                              <div className="flex flex-wrap items-center gap-1">
                                {item.selected_variant?.size && (
                                  <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-700 dark:text-gray-200">
                                    Size: {item.selected_variant.size}
                                  </span>
                                )}
                                {item.selected_variant?.color && (
                                  <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-700 dark:text-gray-200">
                                    Color: {item.selected_variant.color}
                                  </span>
                                )}
                                {!item.selected_variant?.size && !item.selected_variant?.color && (
                                  <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/10 text-[10px] font-bold text-gray-500">
                                    Standard
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-extrabold" style={{ color: accent }}>
                                {currency} {item.total.toLocaleString()}
                                {item.quantity > 1 && (
                                  <span className="text-[10px] font-normal text-gray-400 ml-1">
                                    ({item.quantity} × {currency} {Math.round(item.total / item.quantity).toLocaleString()})
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="flex items-center rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-white/5 overflow-hidden">
                                <button
                                  type="button"
                                  aria-label="Decrease quantity"
                                  onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                  className="w-7 h-7 flex items-center justify-center hover:bg-gray-200/60 dark:hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-6 text-center text-xs font-extrabold">{item.quantity}</span>
                                <button
                                  type="button"
                                  aria-label="Increase quantity"
                                  onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                  className="w-7 h-7 flex items-center justify-center hover:bg-gray-200/60 dark:hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <button
                                type="button"
                                aria-label="Remove item from cart"
                                title="Remove"
                                onClick={() => {
                                  removeItem(item.id);
                                  toast.success('Removed from bag');
                                }}
                                className="w-7 h-7 rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 space-y-2.5">
                      <div className="flex items-center justify-between text-sm font-black">
                        <span>Total</span>
                        <span style={{ color: accent }}>
                          {currency} {totalCartPrice.toLocaleString()}
                        </span>
                      </div>
                      <Link
                        href="/checkout"
                        onClick={() => setOpen(false)}
                        style={{ backgroundColor: accent }}
                        className={`w-full inline-flex items-center justify-center gap-2 py-2.5 text-white text-xs font-extrabold shadow-sm ${btnRadius}`}
                      >
                        <span>Proceed to Checkout</span>
                      </Link>
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* Chat Messages Stream */
              <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y p-3.5 space-y-3 bg-gray-50/70 dark:bg-[#0f0f1b]">
                {messages.map((msg) => {
                  const msgProducts = msg.products && msg.products.length > 0 ? msg.products : null;
                  const shownCount = visibleCounts[msg.id] ?? 3;
                  const visibleProducts = msgProducts ? msgProducts.slice(0, shownCount) : [];
                  const clientRemaining = msgProducts ? Math.max(0, msgProducts.length - visibleProducts.length) : 0;
                  const serverRemaining = Math.max(0, msg.remainingCount ?? 0);
                  const totalRemaining = clientRemaining + serverRemaining;
                  const isFetchingMore = loadingMoreMsgId === msg.id;

                  return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    } space-y-2`}
                  >
                    <div
                      dir={/[\u0600-\u06FF]/.test(msg.content) ? 'rtl' : 'auto'}
                      className={`max-w-[92%] px-4 py-3 text-[15.5px] sm:text-[16px] leading-[1.6] tracking-[-0.005em] shadow-2xs whitespace-pre-wrap break-words ${
                        /[\u0600-\u06FF]/.test(msg.content) ? 'text-right' : 'text-left'
                      } ${
                        msg.role === 'user'
                          ? 'text-white rounded-2xl rounded-tr-sm font-semibold'
                          : 'bg-white dark:bg-[#16162a] text-gray-900 dark:text-gray-50 border border-gray-200/90 dark:border-gray-800 rounded-2xl rounded-tl-sm font-normal'
                      }`}
                      style={
                        msg.role === 'user'
                          ? { backgroundColor: accent }
                          : /[\u0600-\u06FF]/.test(msg.content)
                          ? { fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Noto Sans Arabic", system-ui, sans-serif' }
                          : undefined
                      }
                    >
                      {msg.role === 'assistant' && msg.webSearchUsed && (
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/20 border border-indigo-200/80 dark:border-indigo-500/30">
                            <span>🌐 Web Search</span>
                          </span>
                          {(msg.webSources && msg.webSources.length > 0
                            ? msg.webSources.slice(0, 3)
                            : msg.webSourceUrl
                            ? [{ title: msg.webSourceTitle || 'Source', url: msg.webSourceUrl }]
                            : []
                          ).map((src, sIdx) => (
                            <a
                              key={sIdx}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline opacity-85 hover:opacity-100 max-w-[140px] truncate"
                            >
                              {src.title}
                            </a>
                          ))}
                        </div>
                      )}
                      {msg.content.replace(/[ \t]{2,}/g, ' ')}
                    </div>

                    {/* Real In-Stock Product Cards (Seamless Infinite Load More: 0ms client batch + automatic next-batch fetch!) */}
                    {msgProducts && (
                      <div className="w-full space-y-2">
                        {visibleProducts.map((prod) => {
                          const varSelKey = `${msg.id}:${prod.id}`;
                          const firstInStockVar = prod.variants.find((v) => v.stock > 0) || prod.variants[0];
                          const preferredRec =
                            prod.recommended_variant_id &&
                            prod.variants.some((v) => v.id === prod.recommended_variant_id && v.stock > 0)
                              ? prod.recommended_variant_id
                              : null;
                          const memColor = (sessionMemory.color || '').trim().toLowerCase();
                          const memSize = (sessionMemory.size || '').trim().toLowerCase();
                          const sizeMatchesRequested = (vSize: string | null | undefined, req: string): boolean => {
                            if (!vSize || !req) return false;
                            const vs = vSize.toLowerCase().replace(/\s+/g, '');
                            const rq = req.toLowerCase().replace(/\s+/g, '');
                            if (vs === rq || vs.startsWith(rq)) return true;
                            // Single age e.g. "10y" matches range "9-10y" or "10-11y" (never "5-6y" for "6-7y")
                            const singleAge = rq.match(/^(\d{1,2})y$/);
                            if (singleAge) {
                              const n = parseInt(singleAge[1], 10);
                              const rng = vs.match(/^(\d{1,2})-(\d{1,2})y/);
                              if (rng) return n >= parseInt(rng[1], 10) && n <= parseInt(rng[2], 10);
                            }
                            return false;
                          };
                          const memMatchedVar =
                            memColor || memSize
                              ? prod.variants.find(
                                  (v) =>
                                    v.stock > 0 &&
                                    (!memColor || (v.color || '').toLowerCase().includes(memColor)) &&
                                    (!memSize || sizeMatchesRequested(v.size, memSize))
                                ) ||
                                (memColor && !memSize
                                  ? prod.variants.find(
                                      (v) => v.stock > 0 && (v.color || '').toLowerCase().includes(memColor)
                                    )
                                  : undefined)
                              : undefined;
                          const requestedSizeMissing = Boolean(
                            memSize &&
                              !selectedVariants[varSelKey] &&
                              !prod.variants.some((v) => v.stock > 0 && sizeMatchesRequested(v.size, memSize))
                          );
                          const activeVarId =
                            selectedVariants[varSelKey] ||
                            memMatchedVar?.id ||
                            (requestedSizeMissing ? '' : preferredRec || firstInStockVar?.id || '');
                          const activeVar = prod.variants.find((v) => v.id === activeVarId) || firstInStockVar;
                          const displayPrice = activeVar?.price ?? prod.price;
                          const displayImg = activeVar?.image_url || prod.image_url;
                          const resolvedImgSrc = displayImg
                            ? imgFallbackIds[prod.id]
                              ? displayImg
                              : getPresetImageUrl(displayImg, 'card')
                            : '';
                          const hasBothAxes = prod.colors.length > 1 && prod.sizes.length > 0;
                          const activeColor = activeVar?.color || prod.colors[0] || null;
                          const sizesForActiveColor = hasBothAxes
                            ? prod.variants.filter((v) => v.color === activeColor)
                            : prod.variants;

                          return (
                            <div
                              key={prod.id}
                              className="bg-white dark:bg-[#16162a] border border-gray-200/90 dark:border-gray-800 rounded-xl p-2.5 shadow-2xs space-y-2"
                            >
                              {requestedSizeMissing && (
                                <div className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                                  {sessionMemory.size} not available on this item — pick another size below
                                </div>
                              )}
                              <div className="flex items-start gap-2.5">
                                <Link
                                  href={`/product/${prod.slug}`}
                                  onClick={() => setOpen(false)}
                                  className="relative w-16 h-16 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 shrink-0 border border-gray-200/60"
                                >
                                  {resolvedImgSrc ? (
                                    <Image
                                      src={resolvedImgSrc}
                                      alt={prod.name}
                                      fill
                                      unoptimized
                                      loading="lazy"
                                      sizes="64px"
                                      onError={() => {
                                        if (!imgFallbackIds[prod.id]) {
                                          setImgFallbackIds((prev) => ({ ...prev, [prod.id]: true }));
                                        }
                                      }}
                                      className="object-cover"
                                    />
                                  ) : null}
                                </Link>
                                <div className="flex-1 min-w-0">
                                  <Link
                                    href={`/product/${prod.slug}`}
                                    onClick={() => setOpen(false)}
                                    className="text-[13.5px] font-bold text-gray-900 dark:text-white line-clamp-2 hover:underline leading-snug"
                                  >
                                    {prod.name}
                                  </Link>
                                  <div className="flex items-baseline gap-1.5 mt-1">
                                    <span className="text-[14px] font-black" style={{ color: accent }}>
                                      {currency} {displayPrice.toLocaleString()}
                                    </span>
                                    {prod.compare_at_price && prod.compare_at_price > displayPrice && (
                                      <span className="text-[11.5px] text-gray-400 line-through">
                                        {currency} {prod.compare_at_price.toLocaleString()}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Multi-Variation Selector: Separate Color + Size rows with OOS struck-through & disabled (like PDP!) */}
                              {hasBothAxes ? (
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-extrabold uppercase text-gray-400 mr-0.5">
                                      {lang === 'urdu' ? 'رنگ:' : 'Color:'}
                                    </span>
                                    {prod.colors.map((col) => {
                                      const isColSel = activeColor === col;
                                      const colVars = prod.variants.filter((v) => v.color === col);
                                      const colHasStock = colVars.some((v) => v.stock > 0);
                                      const colSample = colVars.find((v) => v.image_url) || colVars[0];
                                      return (
                                        <button
                                          key={col}
                                          type="button"
                                          disabled={!colHasStock}
                                          onClick={() => {
                                            const match =
                                              prod.variants.find(
                                                (v) => v.color === col && v.size === activeVar?.size && v.stock > 0
                                              ) || prod.variants.find((v) => v.color === col && v.stock > 0);
                                            if (match) {
                                              setSelectedVariants((prev) => ({ ...prev, [varSelKey]: match.id, [prod.id]: match.id }));
                                            }
                                          }}
                                          style={
                                            isColSel && colHasStock
                                              ? { backgroundColor: accent, color: '#fff', borderColor: accent }
                                              : undefined
                                          }
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-all ${
                                            !colHasStock
                                              ? 'line-through opacity-40 border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-white/5 text-gray-400 cursor-not-allowed'
                                              : isColSel
                                              ? 'cursor-pointer'
                                              : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-200 cursor-pointer active:scale-95'
                                          }`}
                                        >
                                          <ColorSwatchDot
                                            colorName={col}
                                            imageUrl={colSample?.image_url}
                                            size="xs"
                                            outOfStock={!colHasStock}
                                          />
                                          <span>{col}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-extrabold uppercase text-gray-400 mr-0.5">
                                      {lang === 'urdu' ? 'سائز:' : 'Size:'}
                                    </span>
                                    {sortBySizeLabel(sizesForActiveColor, (v) => v.size || '').map((v) => {
                                      const isSel = activeVar?.id === v.id;
                                      const isOos = v.stock <= 0 && !prod.is_preorder;
                                      return (
                                        <button
                                          key={v.id}
                                          type="button"
                                          disabled={isOos}
                                          onClick={() =>
                                            setSelectedVariants((prev) => ({ ...prev, [varSelKey]: v.id, [prod.id]: v.id }))
                                          }
                                          style={
                                            isSel && !isOos
                                              ? { backgroundColor: accent, color: '#fff', borderColor: accent }
                                              : undefined
                                          }
                                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all ${
                                            isOos
                                              ? 'line-through opacity-40 border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-white/5 text-gray-400 cursor-not-allowed'
                                              : isSel
                                              ? 'cursor-pointer'
                                              : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-200 cursor-pointer active:scale-95'
                                          }`}
                                        >
                                          {v.size || 'Standard'}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : prod.variants.length > 0 ? (
                                <div className="space-y-1">
                                  {prod.colors.length === 1 && prod.sizes.length > 0 && (
                                    <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                                      {lang === 'urdu' ? 'رنگ:' : 'Color:'}{' '}
                                      <span className="text-gray-800 dark:text-gray-200 font-bold">{prod.colors[0]}</span>
                                    </div>
                                  )}
                                  <div className="flex flex-wrap gap-1">
                                    {sortBySizeLabel(prod.variants, (v) => v.size || v.color || '').map((v) => {
                                      const label =
                                        prod.colors.length === 1 && v.size
                                          ? v.size
                                          : [v.size, v.color].filter(Boolean).join(' / ') || 'Standard';
                                      const isSel = activeVar?.id === v.id;
                                      const isOos = v.stock <= 0 && !prod.is_preorder;
                                      return (
                                        <button
                                          key={v.id}
                                          type="button"
                                          disabled={isOos}
                                          onClick={() =>
                                            setSelectedVariants((prev) => ({ ...prev, [varSelKey]: v.id, [prod.id]: v.id }))
                                          }
                                          style={
                                            isSel && !isOos
                                              ? { backgroundColor: accent, color: '#fff', borderColor: accent }
                                              : undefined
                                          }
                                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all ${
                                            isOos
                                              ? 'line-through opacity-40 border-gray-200 dark:border-gray-800 bg-gray-100 dark:bg-white/5 text-gray-400 cursor-not-allowed'
                                              : isSel
                                              ? 'cursor-pointer'
                                              : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/5 text-gray-700 dark:text-gray-200 cursor-pointer active:scale-95'
                                          }`}
                                        >
                                          {label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : null}

                              <div className="flex items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  onClick={(e) => handleAddProductToCart(prod, e.currentTarget)}
                                  style={{ backgroundColor: accent }}
                                  className={`flex-1 min-w-0 py-2 px-3 text-white text-[12.5px] font-extrabold shadow-xs active:scale-95 transition-transform cursor-pointer ${btnRadius}`}
                                >
                                  {lang === 'urdu' ? 'بیگ میں شامل کریں' : 'Add to Cart'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    sendMessage(`Size chart for ${prod.name}`, {
                                      sizeChartProductId: prod.id,
                                    })
                                  }
                                  className={`shrink-0 whitespace-nowrap py-2 px-3 text-[12px] font-bold border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-white/5 active:scale-95 transition-transform cursor-pointer ${btnRadius}`}
                                >
                                  {lang === 'urdu' ? 'سائز چارٹ' : 'Size Chart'}
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {/* Seamless Infinite Load More (+N): 0ms client expand first, then auto-fetches next batch until all 61+ items are shown! */}
                        {(totalRemaining > 0 || msg.shopFilterUrl) && (
                          <div className="flex items-center gap-2 pt-1">
                            {totalRemaining > 0 && (
                              <button
                                type="button"
                                disabled={isFetchingMore}
                                onClick={() => {
                                  if (clientRemaining > 0) {
                                    setVisibleCounts((prev) => ({
                                      ...prev,
                                      [msg.id]: (prev[msg.id] ?? 3) + 3,
                                    }));
                                  } else if (serverRemaining > 0) {
                                    sendMessage('more', {
                                      silentUserBubble: true,
                                      appendToMsgId: msg.id,
                                    });
                                  }
                                }}
                                style={{ borderColor: accent, color: accent }}
                                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white dark:bg-[#16162a] border text-[12.5px] font-extrabold shadow-2xs hover:brightness-95 active:scale-95 transition-all cursor-pointer disabled:opacity-60 ${btnRadius}`}
                              >
                                {isFetchingMore ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isFetchingMore
                                    ? lang === 'urdu'
                                      ? 'مزید لوڈ ہو رہے ہیں...'
                                      : 'Loading more...'
                                    : lang === 'urdu'
                                    ? `مزید دکھائیں (+${totalRemaining})`
                                    : `Load More (+${totalRemaining})`}
                                </span>
                              </button>
                            )}
                            {msg.shopFilterUrl && (
                              <Link
                                href={msg.shopFilterUrl}
                                onClick={() => setOpen(false)}
                                className={`shrink-0 inline-flex items-center justify-center py-2 px-3 bg-gray-100 dark:bg-white/10 text-gray-800 dark:text-gray-200 text-[12px] font-bold hover:brightness-95 ${btnRadius}`}
                              >
                                {lang === 'urdu' ? 'شاپ میں دیکھیں ←' : 'View All in Shop →'}
                              </Link>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Size Chart Table / Image (Modern, Beginner-Friendly, Readable Typography) */}
                    {msg.sizeChart && (
                      <div className="w-full bg-white dark:bg-[#16162a] border border-gray-200/90 dark:border-gray-800 rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
                        <div className="text-[13.5px] font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
                          <Ruler className="w-4 h-4 shrink-0" style={{ color: accent }} />
                          <span>
                            {msg.sizeChart.name}{' '}
                            <span className="text-[11.5px] font-bold text-gray-500 dark:text-gray-400">
                              ({msg.sizeChart.unit})
                            </span>
                          </span>
                        </div>
                        {msg.sizeChart.image_url && (
                          <img
                            src={msg.sizeChart.image_url}
                            alt={msg.sizeChart.name}
                            className="w-full rounded-xl border border-gray-100"
                          />
                        )}
                        {msg.sizeChart.rows.length > 0 && (
                          <div className="overflow-x-auto rounded-xl border border-gray-200/80 dark:border-gray-800">
                            <table className="w-full text-[12.5px] sm:text-[13px] border-collapse">
                              <thead>
                                <tr className="bg-gray-50 dark:bg-white/5 border-b border-gray-200 dark:border-gray-700">
                                  {Object.keys(msg.sizeChart.rows[0]).map((col) => (
                                    <th
                                      key={col}
                                      className="text-left py-2 px-2.5 font-extrabold text-gray-700 dark:text-gray-200 whitespace-nowrap"
                                    >
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {msg.sizeChart.rows.map((row, ri) => {
                                  const isRecommendedRow = msg.sizeChart?.highlightedRowIndex === ri;
                                  return (
                                    <tr
                                      key={ri}
                                      style={
                                        isRecommendedRow
                                          ? {
                                              backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
                                            }
                                          : undefined
                                      }
                                      className={`border-b last:border-b-0 border-gray-100 dark:border-gray-800 ${
                                        isRecommendedRow
                                          ? 'font-bold'
                                          : 'odd:bg-white even:bg-gray-50/50 dark:odd:bg-transparent dark:even:bg-white/[0.02]'
                                      }`}
                                    >
                                      {Object.values(row).map((val, ci) => (
                                        <td
                                          key={ci}
                                          className={`py-2 px-2.5 whitespace-nowrap ${
                                            ci === 0 || isRecommendedRow
                                              ? 'font-extrabold text-gray-900 dark:text-white'
                                              : 'font-medium text-gray-700 dark:text-gray-300'
                                          }`}
                                        >
                                          {val}
                                          {ci === 0 && isRecommendedRow && (
                                            <span
                                              style={{ backgroundColor: accent }}
                                              className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-black text-white align-middle"
                                            >
                                              ✓ Best Fit
                                            </span>
                                          )}
                                        </td>
                                      ))}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Verified Order Status Card + Direct Track Order Page Link */}
                    {msg.trackedOrder && (
                      <div className="w-full bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3.5 text-[13px] space-y-2 shadow-2xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-extrabold text-emerald-950 dark:text-emerald-100">
                            Order #{msg.trackedOrder.order_number}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase bg-emerald-600 text-white">
                            {msg.trackedOrder.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="text-[12.5px] text-emerald-900 dark:text-emerald-200 space-y-1">
                          <div>
                            Total: <strong>{currency} {msg.trackedOrder.total_amount.toLocaleString()}</strong>
                            {msg.trackedOrder.live_courier_city ? ` · ${msg.trackedOrder.live_courier_city}` : ''}
                          </div>
                          {msg.trackedOrder.live_courier_status && (
                            <div className="font-bold text-emerald-950 dark:text-emerald-100">
                              Live Courier Status: {msg.trackedOrder.live_courier_status}
                            </div>
                          )}
                          {msg.trackedOrder.tracking_number && (
                            <div>
                              Courier: <strong>{msg.trackedOrder.courier_name || 'Assigned'}</strong> · CN:{' '}
                              <span className="font-mono font-bold">{msg.trackedOrder.tracking_number}</span>
                            </div>
                          )}
                          {msg.trackedOrder.items_summary && msg.trackedOrder.items_summary.length > 0 && (
                            <div className="pt-0.5 text-[12px] text-emerald-800 dark:text-emerald-300">
                              Items: {msg.trackedOrder.items_summary.join(', ')}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col sm:flex-row gap-1.5 pt-1">
                          <Link
                            href={msg.trackedOrder.track_url || '/track-order'}
                            onClick={() => setOpen(false)}
                            style={{ backgroundColor: accent }}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-white text-[12.5px] font-extrabold shadow-xs ${btnRadius}`}
                          >
                            <span>View Full Order Details →</span>
                          </Link>
                          {msg.trackedOrder.courier_tracking_url && (
                            <a
                              href={msg.trackedOrder.courier_tracking_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white dark:bg-[#16162a] border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-[12px] font-extrabold ${btnRadius}`}
                            >
                              <span>Track on {msg.trackedOrder.courier_name || 'Courier'} ↗</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Track Order Page Shortcut (when order wasn't verified yet) */}
                    {!msg.trackedOrder && msg.trackPageUrl && (
                      <Link
                        href={msg.trackPageUrl}
                        onClick={() => setOpen(false)}
                        style={{ borderColor: accent, color: accent }}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#16162a] border text-[12.5px] font-extrabold shadow-2xs ${btnRadius}`}
                      >
                        <span>Open Track Order Page →</span>
                      </Link>
                    )}

                    {/* Real Clickable Store Social Media Links */}
                    {msg.socialLinks && msg.socialLinks.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {msg.socialLinks.map((sl, si) => (
                          <a
                            key={si}
                            href={sl.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ borderColor: accent, color: accent }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-[#16162a] border text-[12.5px] font-extrabold shadow-2xs hover:brightness-95 transition-all ${btnRadius}`}
                          >
                            <span>{sl.label} ↗</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {/* WhatsApp Handoff Card */}
                    {msg.whatsappHandoff && (
                      <a
                        href={msg.whatsappHandoff}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (sessionId) {
                            fetch('/api/assistant/feedback', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ type: 'handoff', sessionId, visitorId: getOrCreateVisitorId() }),
                            }).catch(() => {});
                          }
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-extrabold shadow-xs"
                      >
                        <WhatsAppIcon className="w-4 h-4 fill-current" />
                        <span>Chat on WhatsApp</span>
                      </a>
                    )}

                    {/* Quick Reply Chips (Button-only shopping — horizontal scroll strip when > 5 options!) */}
                    {msg.role === 'assistant' &&
                      msg.quickReplies &&
                      msg.quickReplies.length > 0 &&
                      msg.id === messages[messages.length - 1]?.id &&
                      !loading && (
                        msg.quickReplies.length > 5 ? (
                          <div className="w-full flex items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              aria-label="Scroll left"
                              onClick={(e) => {
                                const scroller = e.currentTarget.nextElementSibling as HTMLElement | null;
                                scroller?.scrollBy({ left: -160, behavior: 'smooth' });
                              }}
                              className="shrink-0 w-6 h-7 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] flex items-center justify-center text-gray-500 hover:text-gray-900 cursor-pointer"
                            >
                              ‹
                            </button>
                            <div
                              className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth py-0.5"
                              style={{ WebkitOverflowScrolling: 'touch' }}
                            >
                              {msg.quickReplies.map((chip, ci) => (
                                <button
                                  key={ci}
                                  type="button"
                                  onClick={() => sendMessage(chip)}
                                  style={{ borderColor: `${accent}55`, color: accent }}
                                  className={`shrink-0 whitespace-nowrap px-3.5 py-2 text-[12.5px] font-bold bg-white dark:bg-[#16162a] border hover:brightness-95 transition-all cursor-pointer ${btnRadius}`}
                                >
                                  {chip}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              aria-label="Scroll right"
                              onClick={(e) => {
                                const scroller = e.currentTarget.previousElementSibling as HTMLElement | null;
                                scroller?.scrollBy({ left: 160, behavior: 'smooth' });
                              }}
                              className="shrink-0 w-6 h-7 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] flex items-center justify-center text-gray-500 hover:text-gray-900 cursor-pointer"
                            >
                              ›
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {msg.quickReplies.map((chip, ci) => (
                              <button
                                key={ci}
                                type="button"
                                onClick={() => sendMessage(chip)}
                                style={{ borderColor: `${accent}55`, color: accent }}
                                className={`px-3.5 py-2 text-[12.5px] font-bold bg-white dark:bg-[#16162a] border hover:brightness-95 transition-all cursor-pointer ${btnRadius}`}
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                        )
                      )}

                    {/* Thumbs Up / Down Feedback (Active Pills + Linked Issue Picker) */}
                    {msg.role === 'assistant' && msg.id !== 'welcome' && (
                      <div className="space-y-1.5 pl-0.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleFeedback(msg, 'up')}
                            aria-label="Helpful"
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer active:scale-95 ${
                              msg.feedback === 'up'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                                : 'bg-white/80 dark:bg-white/5 border-gray-200/80 dark:border-gray-800 text-gray-500 hover:text-emerald-600 hover:border-emerald-200'
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                            {msg.feedback === 'up' && <span>Helpful</span>}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFeedback(msg, 'down')}
                            aria-label="Not helpful"
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer active:scale-95 ${
                              msg.feedback === 'down'
                                ? 'bg-red-50 border-red-200 text-red-600 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300'
                                : 'bg-white/80 dark:bg-white/5 border-gray-200/80 dark:border-gray-800 text-gray-500 hover:text-red-500 hover:border-red-200'
                            }`}
                          >
                            <ThumbsDown className="w-3 h-3" />
                            {msg.feedback === 'down' && <span>Disliked</span>}
                          </button>
                        </div>
                        {dislikePromptMsgId === msg.id && (
                          <div className="flex flex-wrap items-center gap-1.5 animate-in fade-in zoom-in-95 duration-200">
                            <span className="text-[11px] font-bold text-gray-500">Issue?</span>
                            {['Wrong size', 'Wrong item', 'Wrong chart', 'Slow'].map((reason) => (
                              <button
                                key={reason}
                                type="button"
                                onClick={() => handleFeedback(msg, 'down', reason)}
                                className="px-2 py-0.5 rounded-full border border-red-200 bg-red-50/70 hover:bg-red-100 text-[11px] font-bold text-red-700 cursor-pointer"
                              >
                                {reason}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setDislikePromptMsgId(null)}
                              aria-label="Dismiss feedback"
                              className="p-0.5 text-gray-400 hover:text-gray-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  );
                })}

                {/* Gentle, 1-click removable session rating bar after 3+ assistant replies */}
                {!loading &&
                  !sessionRated &&
                  messages.filter((m) => m.role === 'assistant' && m.id !== 'welcome').length >= 3 && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200/80 dark:border-gray-800 shadow-2xs animate-in fade-in zoom-in-95 duration-200">
                      <span className="text-[12px] font-bold text-gray-700 dark:text-gray-200">
                        {lang === 'urdu' ? 'کیا یہ اسسٹنٹ مددگار رہا؟' : 'Was this assistant helpful?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSessionRate('up')}
                          aria-label="Rate helpful"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11.5px] font-bold cursor-pointer"
                        >
                          <ThumbsUp className="w-3 h-3" />
                          <span>Yes</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSessionRate('down')}
                          aria-label="Rate not helpful"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-[11.5px] font-bold cursor-pointer"
                        >
                          <ThumbsDown className="w-3 h-3" />
                          <span>No</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSessionRated('dismissed')}
                          aria-label="Dismiss rating prompt"
                          className="p-1 text-gray-400 hover:text-gray-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                {loading && (
                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 text-xs text-gray-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: accent }} />
                      <span>{lang === 'urdu' ? 'جواب تیار ہو رہا ہے...' : 'Thinking...'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleStop}
                      className="text-[11px] font-bold text-gray-400 hover:text-red-500 cursor-pointer"
                    >
                      Stop
                    </button>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}

            {/* Modern Lifted Floating Pill Composer (comfortable bottom breathing room + native safe-area) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="px-3 pt-2.5 pb-[max(1.1rem,env(safe-area-inset-bottom))] bg-white dark:bg-[#16162a] border-t border-gray-200/80 dark:border-gray-800 shadow-[0_-8px_24px_rgba(0,0,0,0.04)] space-y-2.5 shrink-0"
            >
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                <button
                  type="button"
                  onClick={() => sendMessage(lang === 'urdu' ? 'سائز چارٹ دکھائیں' : 'Size chart')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11.5px] font-bold bg-gray-100/90 hover:bg-gray-200/80 dark:bg-white/5 text-gray-700 dark:text-gray-300 shrink-0 cursor-pointer active:scale-95 transition-all"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{lang === 'urdu' ? 'سائز چارٹ' : lang === 'en' ? 'Size Chart' : 'Size chart'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => sendMessage(lang === 'urdu' ? 'میرا آرڈر ٹریک کریں' : 'Track order')}
                  className="px-3 py-1.5 rounded-full text-[11.5px] font-bold bg-gray-100/90 hover:bg-gray-200/80 dark:bg-white/5 text-gray-700 dark:text-gray-300 shrink-0 cursor-pointer active:scale-95 transition-all"
                >
                  {lang === 'urdu' ? 'آرڈر ٹریک' : lang === 'en' ? 'Track Order' : 'Track order'}
                </button>
                <button
                  type="button"
                  onClick={() => sendMessage(lang === 'urdu' ? 'انسان سے بات کرنی ہے' : lang === 'en' ? 'Talk to human' : 'Insaan se baat')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11.5px] font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shrink-0 cursor-pointer active:scale-95 transition-all"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{lang === 'urdu' ? 'انسان سے بات' : lang === 'en' ? 'Talk to Human' : 'Insaan se baat'}</span>
                </button>
                {totalCartItems > 0 && (
                  <Link
                    href="/checkout"
                    onClick={() => setOpen(false)}
                    style={{ backgroundColor: accent }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11.5px] font-extrabold text-white shrink-0 shadow-2xs hover:brightness-105 active:scale-95 transition-all"
                  >
                    <span>
                      {lang === 'urdu'
                        ? `چیک آؤٹ (${totalCartItems}) ←`
                        : `Checkout (${totalCartItems}) →`}
                    </span>
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-2 p-1.5 pl-3.5 rounded-2xl bg-gray-50 dark:bg-[#0f0f1b] border border-gray-200/90 dark:border-gray-700 shadow-inner focus-within:bg-white dark:focus-within:bg-[#131325] focus-within:border-gray-400 dark:focus-within:border-gray-500 transition-all">
                <input
                  type="text"
                  enterKeyHint="send"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage(input);
                    }
                  }}
                  dir={lang === 'urdu' || /[\u0600-\u06FF]/.test(input) ? 'rtl' : 'auto'}
                  placeholder={
                    lang === 'urdu'
                      ? 'پروڈکٹ، سائز یا آرڈر پوچھیں...'
                      : lang === 'en'
                      ? 'Ask products, sizes, orders...'
                      : 'Products, size ya order poochein...'
                  }
                  className="flex-1 h-10 bg-transparent text-[16px] font-medium text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  style={{ backgroundColor: accent }}
                  aria-label="Send message"
                  className="h-9 w-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs hover:brightness-105 active:scale-95 disabled:opacity-40 transition-all cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

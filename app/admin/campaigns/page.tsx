'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Send,
  Sparkles,
  Eye,
  Mail,
  Users,
  ShoppingCart,
  ClipboardList,
  Trash2,
  Settings,
  X,
  Loader2,
} from '@/components/common/Icons';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';
import { useConfirm } from '@/components/admin/shared/AdminConfirmProvider';
import { CampaignProductPicker, PickerProduct } from './components/CampaignProductPicker';
import {
  CampaignProgressRunner,
  CampaignRecord,
  CampaignRecipientLog,
} from './components/CampaignProgressRunner';

type AudienceKey =
  | 'abandoned_carts'
  | 'orders'
  | 'customers'
  | 'email_subscribers'
  | 'whatsapp_leads';

function CampaignsStudioInner() {
  const searchParams = useSearchParams();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [audienceCounts, setAudienceCounts] = useState<Record<AudienceKey, number>>({
    abandoned_carts: 0,
    orders: 0,
    customers: 0,
    email_subscribers: 0,
    whatsapp_leads: 0,
  });
  const [todaySent, setTodaySent] = useState({ gmail: 0, resend: 0, total: 0 });
  const [transportReady, setTransportReady] = useState({
    gmail: false,
    resend: false,
    defaultMode: 'gmail',
  });
  const [products, setProducts] = useState<PickerProduct[]>([]);

  // Composer State
  const [selectedAudiences, setSelectedAudiences] = useState<AudienceKey[]>(['abandoned_carts']);
  const [preselectedIds, setPreselectedIds] = useState<{
    abandoned_cart_ids?: string[];
    order_ids?: string[];
    customer_ids?: string[];
  }>({});
  const [customEmailsRaw, setCustomEmailsRaw] = useState('');
  const [subject, setSubject] = useState('');
  const [headline, setHeadline] = useState('');
  const [promoBadge, setPromoBadge] = useState('SPECIAL OFFER');
  const [couponCode, setCouponCode] = useState('');
  const [messageBody, setMessageBody] = useState(
 'Hi {{name}},\n\nWe handpicked these top styles with an exclusive limited-time offer just for you. Grab your favorite pieces before stock sells out!'
  );
  const [ctaLabel, setCtaLabel] = useState('Shop Offer Now');
  const [ctaUrl, setCtaUrl] = useState('/shop');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [providerMode, setProviderMode] = useState<'auto' | 'resend' | 'gmail'>('auto');
  const [testEmail, setTestEmail] = useState('');

  // Preview & Active Runner
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [resolvedRecipientCount, setResolvedRecipientCount] = useState<number | null>(null);
  const [activeCampaign, setActiveCampaign] = useState<CampaignRecord | null>(null);
  const [recipientLogs, setRecipientLogs] = useState<CampaignRecipientLog[]>([]);
  const [isDispatching, setIsDispatching] = useState(false);
  const [pausing, setPausing] = useState(false);
  const { isBusy, isPending, run } = useSingleFlightAction();
  const submitting = isBusy;
  const stopLoopRef = useRef(false);

  // Read initial deep-link context (?audience=abandoned_carts | orders | customers | leads)
  useEffect(() => {
    const audParam = searchParams.get('audience') || searchParams.get('sources');
    if (audParam) {
      const valid: AudienceKey[] = [
 'abandoned_carts',
 'orders',
 'customers',
 'email_subscribers',
 'whatsapp_leads',
      ];
      const parts = audParam
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is AudienceKey => valid.includes(s as AudienceKey));
      if (parts.length > 0) setSelectedAudiences(parts);
    }

    try {
      const handoffRaw = sessionStorage.getItem('campaign_target_handoff');
      if (handoffRaw) {
        const parsed = JSON.parse(handoffRaw) as {
          abandoned_cart_ids?: string[];
          order_ids?: string[];
          customer_ids?: string[];
        };
        setPreselectedIds(parsed);
        sessionStorage.removeItem('campaign_target_handoff');
      }
    } catch {
      // ignore storage errors
    }
  }, [searchParams]);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const [campRes, prodRes] = await Promise.all([
        fetch('/api/admin/campaigns', { cache: 'no-store' }),
        fetch('/api/products/list', { cache: 'no-store' }),
      ]);
      if (campRes.ok) {
        const d = await campRes.json();
        setCampaigns(d.campaigns || []);
        if (d.audienceCounts) setAudienceCounts(d.audienceCounts);
        if (d.todaySent) setTodaySent(d.todaySent);
        if (d.transportReady) setTransportReady(d.transportReady);
        if (d.campaigns?.[0] && !activeCampaign) {
          loadSingleCampaign(d.campaigns[0].id);
        }
      }
      if (prodRes.ok) {
        const p = await prodRes.json();
        setProducts(p.products || []);
      }
    } catch (e) {
      console.error('[Campaigns] Load failed:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSingleCampaign = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        setActiveCampaign(d.campaign);
        setRecipientLogs(d.recipients || []);
      }
    } catch {
      toast.error('Failed to load campaign details');
    }
  };

  const toggleAudience = (key: AudienceKey) => {
    setSelectedAudiences((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const parseCustomEmails = () =>
    customEmailsRaw
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'));

  const buildComposerPayload = () => ({
    title: subject.trim(),
    subject: subject.trim(),
    headline: headline.trim() || subject.trim(),
    promo_badge: promoBadge.trim(),
    coupon_code: couponCode.trim(),
    message_body: messageBody,
    cta_label: ctaLabel.trim() || 'Shop Offer Now',
    cta_url: ctaUrl.trim() || '/shop',
    product_ids: productIds,
    audience_sources: selectedAudiences,
    abandoned_cart_ids: preselectedIds.abandoned_cart_ids,
    order_ids: preselectedIds.order_ids,
    customer_ids: preselectedIds.customer_ids,
    custom_emails: parseCustomEmails(),
    provider_mode: providerMode,
  });

  const handlePreview = async (sendTest = false) => {
    if (!subject.trim()) {
      toast.error('Please enter an Email Subject first');
      return;
    }
    if (sendTest && !testEmail.trim().includes('@')) {
      toast.error('Enter a valid Test Email address');
      return;
    }
    await run(sendTest ? 'preview-test' : 'preview', async () => {
      try {
        const res = await fetch('/api/admin/campaigns/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...buildComposerPayload(),
            ...(sendTest ? { send_test_to: testEmail.trim() } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || data.success === false) {
          toast.error(data.error || 'Preview failed');
          return;
        }
        setResolvedRecipientCount(data.resolvedCount ?? null);
        if (sendTest) {
          toast.success(`Test preview sent via ${(data.providerUsed || '').toUpperCase()} to ${testEmail}`);
        } else {
          setPreviewHtml(data.html);
        }
      } catch {
        toast.error('Preview request failed');
      }
    });
  };

  const runBatchLoop = async (campaignId: string) => {
    stopLoopRef.current = false;
    setIsDispatching(true);
    try {
      while (!stopLoopRef.current) {
        const res = await fetch(`/api/admin/campaigns/${campaignId}/send-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Batch failed');
          break;
        }
        if (data.campaign) {
          setActiveCampaign(data.campaign);
          setCampaigns((prev) =>
            prev.map((c) => (c.id === data.campaign.id ? data.campaign : c))
          );
        }
        await loadSingleCampaign(campaignId);

        if (data.rateLimited) {
          toast.warning('Provider rate limit reached — campaign safely paused. Resume later or switch to Resend API.');
          break;
        }
        if (data.paused || data.done) {
          if (data.done) toast.success('Campaign delivery completed!');
          break;
        }
      }
    } finally {
      setIsDispatching(false);
      loadDashboard();
    }
  };

  const handleLaunchCampaign = async () => {
    if (!subject.trim()) {
      toast.error('Please enter an Email Subject');
      return;
    }
    if (
      selectedAudiences.length === 0 &&
      parseCustomEmails().length === 0 &&
      !preselectedIds.abandoned_cart_ids?.length &&
      !preselectedIds.order_ids?.length &&
      !preselectedIds.customer_ids?.length
    ) {
      toast.error('Select at least one audience (or enter custom emails)');
      return;
    }

    await run('launch', async () => {
      try {
        const res = await fetch('/api/admin/campaigns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...buildComposerPayload(),
            start_immediately: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || 'Failed to create campaign');
          return;
        }
        toast.success(`Queued ${data.recipientsQueued} unique recipients — sending started!`);
        setActiveCampaign(data.campaign);
        setCampaigns((prev) => [data.campaign, ...prev]);
        setPreselectedIds({});
        await runBatchLoop(data.campaign.id);
      } catch {
        toast.error('Failed to launch campaign');
      }
    });
  };

  const handlePause = async () => {
    if (pausing) return;
    stopLoopRef.current = true;
    if (!activeCampaign) return;
    setPausing(true);
    try {
      const res = await fetch(`/api/admin/campaigns/${activeCampaign.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pause' }),
      });
      if (res.ok) {
        const d = await res.json();
        setActiveCampaign(d.campaign);
        toast.info('Campaign paused');
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Failed to pause campaign');
      }
    } catch {
      toast.error('Failed to pause campaign');
    } finally {
      setPausing(false);
    }
  };

  const handleResume = async () => {
    if (!activeCampaign) return;
    await run('resume', async () => {
      try {
        const res = await fetch(`/api/admin/campaigns/${activeCampaign.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'resume' }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          toast.error(d.error || 'Failed to resume campaign');
          return;
        }
        await runBatchLoop(activeCampaign.id);
      } catch {
        toast.error('Failed to resume campaign');
      }
    });
  };

  const handleRetryFailed = async () => {
    if (!activeCampaign) return;
    await run('retry-failed', async () => {
      try {
        const res = await fetch(`/api/admin/campaigns/${activeCampaign.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'retry_failed' }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          toast.error(d.error || 'Failed to retry failed recipients');
          return;
        }
        await runBatchLoop(activeCampaign.id);
      } catch {
        toast.error('Failed to retry failed recipients');
      }
    });
  };

  const handleDeleteCampaign = async (id: string) => {
    await run(`delete:${id}`, async () => {
      const confirmed = await confirm({
        title: 'Delete Campaign',
        message: 'Delete this campaign and its delivery log? This cannot be undone.',
        variant: 'danger',
        confirmText: 'Delete',
      });
      if (!confirmed) return;
      try {
        const res = await fetch(`/api/admin/campaigns/${id}`, { method: 'DELETE' });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          toast.error(d.error || 'Failed to delete campaign');
          return;
        }
        setCampaigns((prev) => prev.filter((c) => c.id !== id));
        if (activeCampaign?.id === id) {
          setActiveCampaign(null);
          setRecipientLogs([]);
        }
        toast.success('Campaign deleted');
      } catch {
        toast.error('Failed to delete campaign');
      }
    });
  };

  const handleSelectCampaign = async (id: string) => {
    await run(`load:${id}`, async () => {
      await loadSingleCampaign(id);
    });
  };

  const AUDIENCE_CARDS: Array<{
    key: AudienceKey;
    label: string;
    icon: React.ReactNode;
    count: number;
  }> = [
    { key: 'abandoned_carts', label: 'Abandoned Carts', icon: <ShoppingCart className="h-4 w-4" />, count: audienceCounts.abandoned_carts },
    { key: 'orders', label: 'Order Buyers', icon: <ClipboardList className="h-4 w-4" />, count: audienceCounts.orders },
    { key: 'customers', label: 'Customers Directory', icon: <Users className="h-4 w-4" />, count: audienceCounts.customers },
    { key: 'email_subscribers', label: 'Email Leads', icon: <Mail className="h-4 w-4" />, count: audienceCounts.email_subscribers },
    { key: 'whatsapp_leads', label: 'WhatsApp Leads (Email)', icon: <Sparkles className="h-4 w-4" />, count: audienceCounts.whatsapp_leads },
  ];

  const hasSelectionOverride = Boolean(
    preselectedIds.abandoned_cart_ids?.length ||
      preselectedIds.order_ids?.length ||
      preselectedIds.customer_ids?.length
  );

  return (
    <div className="space-y-6 pb-16">
      {/* Header & Daily Quota Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <Send className="h-5 w-5 text-indigo-600" />
            <span>Bulk Offers &amp; Email Campaigns</span>
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Create promo posts, attach real store products, deduplicate audiences, and monitor real-time batch delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 text-xs font-semibold flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${transportReady.gmail ? 'bg-emerald-500' : 'bg-gray-300'}`} />
            <span>Gmail today: {todaySent.gmail}/500</span>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#16162a] border border-gray-200 dark:border-gray-800 text-xs font-semibold flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${transportReady.resend ? 'bg-indigo-500' : 'bg-gray-300'}`} />
            <span>Resend today: {todaySent.resend}</span>
          </div>
          <Link
            href="/admin/settings?tab=email"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-900 dark:bg-white/10 text-white text-xs font-bold hover:opacity-90"
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Gmail / Resend Setup</span>
          </Link>
        </div>
      </div>

      {/* Setup Warning if neither provider configured */}
      {!loading && !transportReady.gmail && !transportReady.resend && (
        <div className="p-4 rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span>
            Configure either <strong>Gmail SMTP</strong> or <strong>Resend API</strong> credentials before sending bulk campaigns.
          </span>
          <Link
            href="/admin/settings?tab=email"
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 text-white font-bold text-center whitespace-nowrap"
          >
            Configure Email Settings →
          </Link>
        </div>
      )}

      {/* Live Progress Runner (if an active campaign is loaded/running) */}
      <CampaignProgressRunner
        campaign={activeCampaign}
        recipients={recipientLogs}
        isDispatching={isDispatching}
        pausing={pausing}
        pendingKey={isPending('resume') ? 'resume' : isPending('retry-failed') ? 'retry-failed' : pausing ? 'pause' : null}
        onStartOrResume={handleResume}
        onPause={handlePause}
        onRetryFailed={handleRetryFailed}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Composer Main Column */}
        <div className="xl:col-span-2 bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
            <h2 className="text-sm font-black text-gray-900 dark:text-white">
              1. Target Audience (Auto-Deduplicated)
            </h2>
            {resolvedRecipientCount !== null && (
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold">
                {resolvedRecipientCount} unique emails
              </span>
            )}
          </div>

          {hasSelectionOverride && (
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200 flex items-center justify-between gap-2">
              <span>
                Targeting specific selected rows (
                {preselectedIds.abandoned_cart_ids?.length ||
                  preselectedIds.order_ids?.length ||
                  preselectedIds.customer_ids?.length}{' '}
                items)
              </span>
              <button
                type="button"
                onClick={() => setPreselectedIds({})}
                className="font-bold underline cursor-pointer"
              >
                Use Full Audience Instead
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {AUDIENCE_CARDS.map((card) => {
              const active = selectedAudiences.includes(card.key);
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => toggleAudience(card.key)}
                  className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'border-gray-200 dark:border-gray-800 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400 mb-1">
                    {card.icon}
                    <span className="text-sm font-black text-gray-900 dark:text-white">{card.count}</span>
                  </div>
                  <div className="text-[11.5px] font-bold text-gray-800 dark:text-gray-200">{card.label}</div>
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Extra Custom Emails (Optional, comma separated)
            </label>
            <input
              type="text"
              value={customEmailsRaw}
              onChange={(e) => setCustomEmailsRaw(e.target.value)}
              placeholder="vip1@gmail.com, vip2@gmail.com"
              className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white"
            />
          </div>

          <hr className="border-gray-100 dark:border-gray-800" />

          <h2 className="text-sm font-black text-gray-900 dark:text-white">
            2. Create Offer / Post &amp; Attach Products
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Email Subject *
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Flat 20% OFF Winter Clearance!"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Promo Badge
              </label>
              <input
                type="text"
                value={promoBadge}
                onChange={(e) => setPromoBadge(e.target.value)}
                placeholder="e.g. FLASH SALE · LIMITED TIME"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Headline inside Email
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Defaults to Subject if blank"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Coupon Code (Optional)
              </label>
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="e.g. SAVE20"
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs font-mono text-gray-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Offer Text / Post Body (supports {'{{name}}'}, {'{{coupon_code}}'})
            </label>
            <textarea
              rows={4}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Button Text
              </label>
              <input
                type="text"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Button Redirect URL
              </label>
              <input
                type="text"
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                placeholder="/shop or https://..."
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3.5 py-2 text-xs text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
                Delivery Engine
              </label>
              <select
                value={providerMode}
                onChange={(e) => setProviderMode(e.target.value as 'auto' | 'resend' | 'gmail')}
                className="w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3 py-2 text-xs font-semibold text-gray-900 dark:text-white"
              >
                <option value="auto">Smart Auto (Resend → Gmail)</option>
                <option value="resend">Resend API Only</option>
                <option value="gmail">Gmail SMTP Only</option>
              </select>
            </div>
          </div>

          <CampaignProductPicker products={products} selectedIds={productIds} onChange={setProductIds} />

          {/* Preview + Test + Launch Bar */}
          <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
            <div className="flex gap-2 flex-1">
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="Test email address..."
                className="flex-1 min-w-0 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-3 py-2 text-xs text-gray-900 dark:text-white"
              />
              <button
                type="button"
                disabled={submitting}
                aria-busy={isPending('preview-test') || undefined}
                onClick={() => handlePreview(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold hover:bg-gray-50 cursor-pointer whitespace-nowrap active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPending('preview-test') && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Send Test
              </button>
            </div>

            <button
              type="button"
              disabled={submitting}
              aria-busy={isPending('preview') || undefined}
              onClick={() => handlePreview(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-200 text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPending('preview') ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
              <span>Preview Offer</span>
            </button>

            <button
              type="button"
              disabled={submitting || isDispatching}
              aria-busy={isPending('launch') || undefined}
              onClick={handleLaunchCampaign}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isPending('launch') ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              <span>{isPending('launch') ? 'Starting...' : 'Run Bulk Campaign'}</span>
            </button>
          </div>
        </div>

        {/* Campaign History Sidebar */}
        <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-5 space-y-3">
          <h2 className="text-sm font-black text-gray-900 dark:text-white">
            Recent Campaigns ({campaigns.length})
          </h2>
          {campaigns.length === 0 ? (
            <p className="text-xs text-gray-500 py-6 text-center">No campaigns created yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
              {campaigns.map((c) => {
                const isSelected = activeCampaign?.id === c.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      if (isBusy) return;
                      handleSelectCampaign(c.id);
                    }}
                    aria-busy={isPending(`load:${c.id}`) || undefined}
                    className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                        : 'border-gray-200 dark:border-gray-800 hover:border-gray-300'
                    } ${isBusy ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-xs text-gray-900 dark:text-white line-clamp-1 flex items-center gap-1.5">
                        {isPending(`load:${c.id}`) && <Loader2 className="h-3 w-3 animate-spin shrink-0 text-indigo-500" />}
                        {c.title}
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        aria-busy={isPending(`delete:${c.id}`) || undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCampaign(c.id);
                        }}
                        className="text-gray-400 hover:text-rose-500 p-0.5 cursor-pointer active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Delete campaign"
                      >
                        {isPending(`delete:${c.id}`) ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-gray-500">
                      <span>
                        {c.sent_count}/{c.total_count} sent · {c.failed_count} failed
                      </span>
                      <span className="uppercase font-bold text-[10px]">{c.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Live Preview Modal */}
      {previewHtml && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
              <div className="text-sm font-black text-gray-900 dark:text-white">Live Email Offer Preview</div>
              <button
                type="button"
                onClick={() => setPreviewHtml(null)}
                className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer active:scale-90"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <iframe
              title="Campaign Preview"
              srcDoc={previewHtml}
              className="w-full flex-1 min-h-[520px] bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminCampaignsPage() {
  return (
    <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />}>
      <CampaignsStudioInner />
    </Suspense>
  );
}

'use client';

import React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ExternalLink, Mail, Sparkles, CheckCircle2, Info, Loader2 } from '@/components/common/Icons';
import ToggleSwitch from '@/components/common/ToggleSwitch';
import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';

export type EmailDeliveryProvider = 'gmail' | 'resend' | 'auto';

interface EmailTabProps {
  emailProvider: EmailDeliveryProvider;
  setEmailProvider: (val: EmailDeliveryProvider) => void;
  smtpEmail: string;
  setSmtpEmail: (val: string) => void;
  smtpAppPassword: string;
  setSmtpAppPassword: (val: string) => void;
  smtpFromName: string;
  setSmtpFromName: (val: string) => void;
  resendApiKey: string;
  setResendApiKey: (val: string) => void;
  resendFromEmail: string;
  setResendFromEmail: (val: string) => void;
  resendFromName: string;
  setResendFromName: (val: string) => void;
  adminNotificationEmail: string;
  setAdminNotificationEmail: (val: string) => void;
  lowStockThreshold: number;
  setLowStockThreshold: (val: number) => void;
  emailNotifications: Record<string, boolean>;
  setEmailNotifications: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;

  abandonedCartEmailEnabled: boolean;
  setAbandonedCartEmailEnabled: (val: boolean) => void;
  abandonedCartAdminNotify: boolean;
  setAbandonedCartAdminNotify: (val: boolean) => void;
  abandonedCartEmailSubject: string;
  setAbandonedCartEmailSubject: (val: string) => void;
  abandonedCartEmailTemplate: string;
  setAbandonedCartEmailTemplate: (val: string) => void;
}

const CUSTOMER_EMAILS = [
  { key: 'order_placed', label: 'Order Placed Confirmation' },
  { key: 'order_confirmed', label: 'Order Confirmed (admin approved)' },
  { key: 'order_processing', label: 'Order Processing Notification' },
  { key: 'order_shipped', label: 'Order Shipped + Tracking Info' },
  { key: 'postex_shipped', label: 'Order Dispatched via PostEx' },
  { key: 'order_out_for_delivery', label: 'Order Out for Delivery' },
  { key: 'order_delivered', label: 'Order Delivered Confirmation' },
  { key: 'order_cancelled', label: 'Order Cancelled Notification' },
  { key: 'order_refunded', label: 'Order Refunded Notification' },
  { key: 'review_request', label: 'Review Request (after delivery)' },
  { key: 'welcome', label: 'Welcome Email (on register)' },
  { key: 'password_reset', label: 'Password Reset Request' },
  { key: 'password_changed', label: 'Password Changed Confirmation' },
];

const ADMIN_EMAILS = [
  { key: 'admin_postex_shipped', label: 'PostEx Order Fulfillment Alert' },
  { key: 'admin_new_order', label: 'New Order Placed Alert' },
  { key: 'admin_order_cancelled', label: 'Order Cancelled Alert' },
  { key: 'admin_low_stock', label: 'Low Stock Alert Notification' },
  { key: 'admin_new_customer', label: 'New Customer Registered Alert' },
  { key: 'admin_new_review', label: 'New Review Submitted Notification' },
  { key: 'admin_contact_form', label: 'Contact Form Submission Alert' },
  { key: 'admin_abandoned_cart', label: 'Abandoned Cart Admin Alert' },
];

export default function EmailTab({
  emailProvider,
  setEmailProvider,
  smtpEmail,
  setSmtpEmail,
  smtpAppPassword,
  setSmtpAppPassword,
  smtpFromName,
  setSmtpFromName,
  resendApiKey,
  setResendApiKey,
  resendFromEmail,
  setResendFromEmail,
  resendFromName,
  setResendFromName,
  adminNotificationEmail,
  setAdminNotificationEmail,
  lowStockThreshold,
  setLowStockThreshold,
  emailNotifications,
  setEmailNotifications,

  abandonedCartEmailEnabled,
  setAbandonedCartEmailEnabled,
  abandonedCartAdminNotify,
  setAbandonedCartAdminNotify,
  abandonedCartEmailSubject,
  setAbandonedCartEmailSubject,
  abandonedCartEmailTemplate,
  setAbandonedCartEmailTemplate,
}: EmailTabProps) {
  const { isBusy, isPending, run } = useSingleFlightAction();
  const testingProvider: 'gmail' | 'resend' | null = isPending('test:gmail')
    ? 'gmail'
    : isPending('test:resend')
      ? 'resend'
      : null;

  const handleToggleNotification = (key: string) => {
    setEmailNotifications((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSetAllCustomer = (enabled: boolean) => {
    setEmailNotifications((prev) => {
      const updated = { ...prev };
      CUSTOMER_EMAILS.forEach((item) => {
        updated[item.key] = enabled;
      });
      return updated;
    });
  };

  const handleSetAllAdmin = (enabled: boolean) => {
    setEmailNotifications((prev) => {
      const updated = { ...prev };
      ADMIN_EMAILS.forEach((item) => {
        updated[item.key] = enabled;
      });
      return updated;
    });
  };

  const handleSendTestEmail = async (provider: 'gmail' | 'resend') => {
    if (provider === 'gmail' && !smtpEmail.trim()) {
      toast.error('Please enter a Gmail SMTP Address first');
      return;
    }
    if (provider === 'resend' && !resendFromEmail.trim()) {
      toast.error('Please enter a Resend Verified From Email first');
      return;
    }
    await run(`test:${provider}`, async () => {
      try {
        toast.loading(`Sending ${provider.toUpperCase()} test email...`, { id: 'test-email' });
        const res = await fetch('/api/settings/test-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            smtpEmail: smtpEmail.trim(),
            smtpAppPassword: smtpAppPassword.trim(),
            smtpFromName: smtpFromName.trim(),
            resendApiKey: resendApiKey.trim(),
            resendFromEmail: resendFromEmail.trim(),
            resendFromName: resendFromName.trim(),
            adminNotificationEmail: adminNotificationEmail.trim(),
          }),
        });
        const data = await res.json();
        if (data.success) {
          toast.success(data.message || 'Test email sent successfully!', { id: 'test-email' });
        } else {
          toast.error(data.error || 'Failed to send test email.', { id: 'test-email' });
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to send test email.', { id: 'test-email' });
      }
    });
  };

  const showResendGuide = emailProvider === 'resend' || emailProvider === 'auto';
  const showGmailGuide = emailProvider === 'gmail' || emailProvider === 'auto';

  return (
    <div className="space-y-6">
      {/* Top Shortcuts: Templates + Bulk Offers Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#16162a] p-5 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">Shopify-style Email Templates</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Customize HTML order &amp; recovery templates, subjects, and variables.
            </p>
          </div>
          <Link
            href="/admin/settings/email/templates"
            className="rounded-xl bg-[#1a1a2e] dark:bg-[#e94560] hover:opacity-90 active:scale-95 text-white px-4 py-2.5 text-xs font-bold text-center transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
          >
            🎨 Customizer Templates
          </Link>
        </div>

        <div className="bg-gradient-to-br from-indigo-50 via-white to-violet-50 dark:from-indigo-950/35 dark:via-[#16162a] dark:to-violet-950/25 p-5 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/50 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-indigo-950 dark:text-white flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>Bulk Offers &amp; Email Campaigns</span>
            </h3>
            <p className="text-xs text-indigo-800/80 dark:text-indigo-200/80">
              Attach real products, write promo offers, target Orders / Abandoned Carts / Leads &amp; track live progress.
            </p>
          </div>
          <Link
            href="/admin/campaigns"
            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white px-4 py-2.5 text-xs font-bold text-center transition-all cursor-pointer shadow-sm whitespace-nowrap shrink-0"
          >
            🚀 Open Campaigns Studio
          </Link>
        </div>
      </div>

      {/* Email Delivery Provider Mode + Interactive Step-by-Step Guide */}
      <div className="bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white">Email Delivery Mode (Gmail SMTP vs Resend)</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Choose how order notifications, abandoned cart emails, and bulk campaigns are delivered.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 self-start">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Active: {emailProvider === 'auto' ? 'Smart Auto (Resend + Gmail)' : emailProvider === 'resend' ? 'Resend API' : 'Gmail SMTP'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'gmail' as const,
                title: 'Gmail SMTP (Free)',
                badge: '~500/day limit',
                desc: 'Uses your Gmail + 16-char App Password. Best for daily orders & small batches.',
              },
              {
                id: 'resend' as const,
                title: 'Resend API (High Volume)',
                badge: 'Domain Verified',
                desc: 'Fast REST API for bulk promo offers & clean inbox placement from your own domain.',
              },
              {
                id: 'auto' as const,
                title: 'Smart Auto (Recommended)',
                badge: 'Auto Failover',
                desc: 'Uses Resend when configured and automatically falls back to Gmail SMTP if needed.',
              },
            ]
          ).map((opt) => {
            const active = emailProvider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEmailProvider(opt.id)}
                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer ${
                  active
                    ? 'border-[#e94560] bg-rose-50/50 dark:bg-rose-950/20 shadow-xs'
                    : 'border-gray-200 dark:border-gray-800 bg-gray-50/40 dark:bg-[#0f0f1b]/40 hover:border-gray-300 dark:hover:border-gray-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-extrabold text-gray-900 dark:text-white">{opt.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-[#e94560] text-white'
                        : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {opt.badge}
                  </span>
                </div>
                <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Dynamic Setup Guide based on selected option */}
        <div className="rounded-xl border border-sky-200 dark:border-sky-900/50 bg-sky-50/70 dark:bg-sky-950/20 p-4 space-y-3 text-xs text-sky-950 dark:text-sky-100">
          <div className="flex items-center gap-2 font-bold text-sky-900 dark:text-sky-200">
            <Info className="h-4 w-4 shrink-0" />
            <span>Step-by-Step Setup Guide (Aage Kahan Kya Karna Hai)</span>
          </div>

          {showResendGuide && (
            <div className="space-y-1.5 pl-1">
              <p className="font-bold text-[11px] uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Resend API Setup Steps (Bulk &amp; High-Deliverability):
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-gray-700 dark:text-gray-300 leading-relaxed">
                <li>
                  <a href="https://resend.com/signup" target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline">resend.com</a> par free account banayein (100 emails/day free, 3,000/mo free; Pro = 50,000/mo).
                </li>
                <li>
                  <a href="https://resend.com/domains" target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline">Resend → Domains</a> mein ja kar apna domain add karein (e.g. <code className="px-1 rounded bg-white/80 dark:bg-black/30">yourdomain.com</code>) — jo <strong>DKIM / SPF TXT &amp; MX</strong> records milen wo <strong>Cloudflare DNS</strong> mein add karke <strong>Verify</strong> click karein.
                </li>
                <li>
                  <a href="https://resend.com/api-keys" target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline">Resend → API Keys → Create API Key</a> (Sending access) banayein aur <code className="px-1 rounded bg-white/80 dark:bg-black/30">re_...</code> key neeche <strong>Resend API Key</strong> field mein paste karein.
                </li>
                <li>
                  <strong>Verified From Email</strong> mein apna domain address likhein (e.g. <code className="px-1 rounded bg-white/80 dark:bg-black/30">orders@yourdomain.com</code>) → <strong>Send Test Resend</strong> click karke verify karein → <strong>Save Settings</strong> dabayein.
                </li>
              </ol>
            </div>
          )}

          {showGmailGuide && (
            <div className="space-y-1.5 pl-1 pt-1 border-t border-sky-200/70 dark:border-sky-800/40 first:border-t-0 first:pt-0">
              <p className="font-bold text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Gmail SMTP Setup Steps:
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-gray-700 dark:text-gray-300 leading-relaxed">
                <li>Google Account par <strong>2-Step Verification</strong> ON karein.</li>
                <li>
                  <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" className="font-bold text-[#e94560] hover:underline">myaccount.google.com/apppasswords</a> se ek 16-character App Password generate karein.
                </li>
                <li>Apna Gmail address + 16-character App Password neeche dal kar <strong>Send Test Gmail</strong> se test karein (standard Gmail limit ~500 emails/24h).</li>
              </ol>
            </div>
          )}
        </div>
      </div>

      {/* Gmail SMTP + Resend API Credentials Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gmail SMTP Card */}
        <div className="bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4 transition-colors">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Mail className="h-4 w-4 text-rose-500" />
                <span>Gmail SMTP Credentials</span>
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Direct SSL SMTPS via Gmail (`smtp.gmail.com:465`).
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
              Encrypted
            </span>
          </div>

          <div className="space-y-4 pt-2 border-t border-gray-150 dark:border-gray-800">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Gmail SMTP Address
              </label>
              <input
                type="email"
                value={smtpEmail}
                onChange={(e) => setSmtpEmail(e.target.value)}
                placeholder="e.g. store@gmail.com"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Gmail App Password
              </label>
              <input
                type="password"
                value={smtpAppPassword}
                onChange={(e) => setSmtpAppPassword(e.target.value)}
                placeholder="Leave blank to keep saved password"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#e94560] hover:underline"
              >
                <span>Generate 16-char Gmail App Password</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Gmail From Name
              </label>
              <input
                type="text"
                value={smtpFromName}
                onChange={(e) => setSmtpFromName(e.target.value)}
                placeholder="e.g. Our Store"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => handleSendTestEmail('gmail')}
                disabled={isBusy}
                aria-busy={testingProvider === 'gmail' || undefined}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-white/5 hover:bg-gray-100 dark:hover:bg-white/10 text-gray-800 dark:text-gray-200 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {testingProvider === 'gmail' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '📧'}
                {testingProvider === 'gmail' ? 'Sending Gmail Test...' : 'Send Test Gmail SMTP'}
              </button>
            </div>
          </div>
        </div>

        {/* Resend API Card */}
        <div className="bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/40 shadow-sm space-y-4 transition-colors">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-500" />
                <span>Resend API Credentials</span>
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                API-first bulk delivery on Cloudflare Workers &amp; Vercel.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
              Bulk Ready
            </span>
          </div>

          <div className="space-y-4 pt-2 border-t border-gray-150 dark:border-gray-800">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Resend API Key
              </label>
              <input
                type="password"
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
                placeholder="re_... (leave blank to keep saved key)"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-indigo-500 focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
              <a
                href="https://resend.com/api-keys"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                <span>Open Resend API Keys Dashboard</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Verified From Email (Resend Domain)
              </label>
              <input
                type="email"
                value={resendFromEmail}
                onChange={(e) => setResendFromEmail(e.target.value)}
                placeholder="e.g. orders@yourdomain.com"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-indigo-500 focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
              <p className="text-[10.5px] text-gray-500 dark:text-gray-400 mt-1">
                Domain must be verified in Resend (`resend.com/domains`) via Cloudflare DNS records.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Resend Sender Name
              </label>
              <input
                type="text"
                value={resendFromName}
                onChange={(e) => setResendFromName(e.target.value)}
                placeholder="e.g. Our Store Offers"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-indigo-500 focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => handleSendTestEmail('resend')}
                disabled={isBusy}
                aria-busy={testingProvider === 'resend' || undefined}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-200 px-4 py-2.5 text-xs font-bold transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {testingProvider === 'resend' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '🚀'}
                {testingProvider === 'resend' ? 'Sending Resend Test...' : 'Send Test Resend API'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Admin Recipient + Low Stock + Abandoned Cart Recovery */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-gray-900 dark:text-white">Admin Alerts &amp; Stock Threshold</h3>
          <div className="space-y-4 pt-2 border-t border-gray-150 dark:border-gray-800">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Admin Notification &amp; Test Recipient Email
              </label>
              <input
                type="email"
                value={adminNotificationEmail}
                onChange={(e) => setAdminNotificationEmail(e.target.value)}
                placeholder="e.g. owner@gmail.com"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
              <p className="text-[10.5px] text-gray-500 mt-1">
                Receives new order alerts, low-stock warnings, test emails, and campaign previews.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Low Stock Warning Threshold
              </label>
              <div className="flex items-center gap-2 mt-1.5">
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(Number(e.target.value) || 5)}
                  className="w-24 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-semibold text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
                />
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">units remaining</span>
              </div>
            </div>
          </div>
        </div>

        {/* Abandoned Cart Email Settings */}
        <div className="bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4 transition-colors">
          <h3 className="text-base font-bold text-gray-900 dark:text-white">Abandoned Cart Recovery</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Automatically follow up with customers who left items in their cart.
          </p>

          <div className="space-y-4 pt-2 border-t border-gray-150 dark:border-gray-800">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={abandonedCartEmailEnabled}
                onChange={(e) => setAbandonedCartEmailEnabled(e.target.checked)}
                className="rounded border-gray-300 dark:border-gray-750 text-[#e94560] focus:ring-[#e94560] h-4 w-4"
              />
              <span className="text-xs font-semibold text-gray-750 dark:text-gray-350">
                Enable Recovery Email (5 mins delay)
              </span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={abandonedCartAdminNotify}
                onChange={(e) => setAbandonedCartAdminNotify(e.target.checked)}
                className="rounded border-gray-300 dark:border-gray-750 text-[#e94560] focus:ring-[#e94560] h-4 w-4"
              />
              <span className="text-xs font-semibold text-gray-750 dark:text-gray-350">
                Notify Admin on Cart Abandoned
              </span>
            </label>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Recovery Email Subject
              </label>
              <input
                type="text"
                value={abandonedCartEmailSubject}
                onChange={(e) => setAbandonedCartEmailSubject(e.target.value)}
                placeholder="e.g. You left items in your cart!"
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Recovery Email Template
              </label>
              <textarea
                value={abandonedCartEmailTemplate}
                onChange={(e) => setAbandonedCartEmailTemplate(e.target.value)}
                placeholder="Hi {{name}}, you left items in your cart..."
                rows={4}
                className="mt-1.5 w-full rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-[#0f0f1b]/50 px-4 py-2.5 text-sm font-medium text-gray-900 dark:text-white focus:border-[#1a1a2e] dark:focus:border-[#e94560] focus:bg-white dark:focus:bg-[#16162a] focus:outline-none transition-all resize-none"
              />
              <p className="text-[10px] text-gray-450 mt-1">
                Use <code>{"{{name}}"}</code> for customer name, and <code>{"{{checkout_url}}"}</code> for the recovery checkout URL.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Email Notification Toggles */}
      <div className="bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4 transition-colors">
        <h3 className="text-base font-bold text-gray-900 dark:text-white">Email Notification Triggers</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Enable or disable automated email notification templates for customers and administrators.
        </p>

        <div className="space-y-4 pt-2 border-t border-gray-150 dark:border-gray-800">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#e94560]">Customer Templates</h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSetAllCustomer(true)}
                  className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Enable All
                </button>
                <span className="text-gray-300 dark:text-gray-700">|</span>
                <button
                  type="button"
                  onClick={() => handleSetAllCustomer(false)}
                  className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Disable All
                </button>
              </div>
            </div>
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-2">
              {CUSTOMER_EMAILS.map((item) => (
                <div key={item.key} className="flex items-center gap-3 select-none">
                  <ToggleSwitch
                    size="sm"
                    checked={!!emailNotifications[item.key]}
                    onChange={() => handleToggleNotification(item.key)}
                    ariaLabel={item.label}
                  />
                  <span className="text-xs font-semibold text-gray-750 dark:text-gray-350">{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-gray-150 dark:border-gray-850">
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#e94560]">Admin Alerts</h4>
                <span className="text-[10px] font-medium bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-full">
                  Default: OFF
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSetAllAdmin(true)}
                  className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Enable All
                </button>
                <span className="text-gray-300 dark:text-gray-700">|</span>
                <button
                  type="button"
                  onClick={() => handleSetAllAdmin(false)}
                  className="text-[11px] font-semibold text-rose-500 hover:text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Disable All
                </button>
              </div>
            </div>
            <div className="space-y-2.5">
              {ADMIN_EMAILS.map((item) => (
                <div key={item.key} className="flex items-center gap-3 select-none">
                  <ToggleSwitch
                    size="sm"
                    checked={!!emailNotifications[item.key]}
                    onChange={() => handleToggleNotification(item.key)}
                    ariaLabel={item.label}
                  />
                  <span className="text-xs font-semibold text-gray-750 dark:text-gray-350">{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

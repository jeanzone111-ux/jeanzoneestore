import React from 'react';
import { getSettings } from '@/lib/services/settings';
import { getDomainBrand, stripBrandSuffix } from '@/lib/utils/getDomainBrand';
import { getDomainConfig } from '@/lib/config/domains';
import { Metadata } from 'next';
import { sanitizeHtml } from '@/lib/security/sanitizeHtml';

export const revalidate = 2592000; // 30 days ISR — webhooks purge on admin save

export async function generateMetadata(): Promise<Metadata> {
  try {
    const brand = await getDomainBrand();
    const settings = await getSettings();
    const siteUrl = settings?.store_url?.replace(/\/+$/, '') || process.env.NEXT_PUBLIC_SITE_URL || '';
    const ogImage = settings.banner_url || settings.logo_url || '';
    const title = `Privacy Policy | ${brand.name}`;
    const description = `Read our privacy policy to understand how ${brand.name} collects, uses, and protects your personal data.`;
    return {
      // The root layout title template appends the brand — never append it here.
      title: stripBrandSuffix(title, brand.name),
      description,
      alternates: { canonical: `${siteUrl}/privacy-policy` },
      openGraph: {
        title,
        description,
        url: `${siteUrl}/privacy-policy`,
        type: 'website',
        images: ogImage ? [{ url: ogImage, width: 1200, height: 630, alt: brand.name }] : [],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: ogImage ? [ogImage] : [],
      },
    };
  } catch {
    return {
      title: 'Privacy Policy',
      description: 'Read our privacy policy.',
    };
  }
}

export default async function PrivacyPolicyPage() {
  const settings = await getSettings();
  const siteUrl = settings?.store_url?.replace(/\/+$/, '') || process.env.NEXT_PUBLIC_SITE_URL || 'localhost:3000';
  const storeName = getDomainConfig(siteUrl).name;
  
  let supportEmail = settings.header_top_bar_email;
  if (!supportEmail) {
    let domain = 'store.com';
    if (settings.store_url) {
      try {
        const parsed = new URL(settings.store_url);
        domain = parsed.hostname.replace('www.', '');
      } catch (e) {}
    }
    supportEmail = `support@${domain}`;
  }

  const supportPhone = settings.header_top_bar_phone || '';
  const privacyContent = settings.privacy_policy_content;

  return (
    <div className="min-h-[60vh] bg-gray-50 dark:bg-[#0f0f1b] py-12 px-4 sm:px-6 lg:px-8 animate-fade-in">
      <div className="max-w-3xl mx-auto bg-white dark:bg-[#16162a] rounded-3xl border border-gray-200 dark:border-gray-800 p-8 sm:p-10 shadow-sm">
        <h1 className="text-3xl font-black text-gray-900 dark:text-white border-b border-gray-100 dark:border-gray-800 pb-4 mb-6">
          Privacy Policy
        </h1>
        <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300 space-y-6">
          {privacyContent ? (
            <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(privacyContent) }} />
          ) : (
            <>
              <p>
                At <strong>{storeName}</strong>, we are committed to maintaining the trust and confidence of our visitors and customers.
                This Privacy Policy explains how we collect, use, and safeguard your personal information when you use our services.
              </p>

              <h2 className="text-xl font-bold mt-6 text-gray-900 dark:text-white">1. Information We Collect</h2>
              <p>
                When you visit the site, place an order via WhatsApp, or create an account, we may collect the following information:
              </p>
              <ul className="list-disc pl-6 space-y-1">
                <li><strong>Personal details:</strong> Your name, email address, phone number, and shipping address.</li>
                <li><strong>Order details:</strong> The products you buy, quantities, total amount, and shopping cart history.</li>
                <li><strong>Device details:</strong> Your IP address, browser type, and cookie data to optimize the store experience.</li>
              </ul>

              <h2 className="text-xl font-bold mt-6 text-gray-900 dark:text-white">2. How We Use Your Information</h2>
              <p>
                We use your personal data to provide a seamless e-commerce service:
              </p>
              <ul className="list-disc pl-6 space-y-1">
                <li>Processing orders, managing deliveries, and sending order confirmation updates via WhatsApp.</li>
                <li>Allowing you to track order history under your user account profile.</li>
                <li>Optimizing website speed, layouts, and tracking pixels (e.g. Meta Pixel) to improve user interactions.</li>
                <li>Sending newsletter updates if you explicitly subscribe via our footer form.</li>
              </ul>

              <h2 className="text-xl font-bold mt-6 text-gray-900 dark:text-white">3. Data Retention and WhatsApp Orders</h2>
              <p>
                Since {storeName} processes final order transactions through WhatsApp, your checkout data is securely forwarded to our support representative to complete fulfillment. We do not sell, rent, or lease your personal information to third parties.
              </p>

              <h2 className="text-xl font-bold mt-6 text-gray-900 dark:text-white">4. Cookies and Customizer Toggles</h2>
              <p>
                We use functional cookies to save items in your shopping cart (stored locally via your browser) and remember your preferences like dark/light mode toggles.
              </p>

              <h2 className="text-xl font-bold mt-6 text-gray-900 dark:text-white">5. Contact Us</h2>
              <p>
                If you have any questions about this Privacy Policy, your personal data, or wish to request data deletion, please contact us:
              </p>
              <ul className="list-disc pl-6 space-y-1">
                <li><strong>Email:</strong> {supportEmail}</li>
                <li><strong>Phone/WhatsApp:</strong> {supportPhone}</li>
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

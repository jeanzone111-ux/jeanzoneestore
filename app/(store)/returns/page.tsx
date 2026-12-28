import React from 'react';
import { getSettings } from '@/lib/services/settings';
import { getDomainBrand, stripBrandSuffix } from '@/lib/utils/getDomainBrand';
import { Metadata } from 'next';
import { sanitizeHtml } from '@/lib/security/sanitizeHtml';

export const revalidate = 2592000; // 30 days ISR — webhooks purge on admin save

export async function generateMetadata(): Promise<Metadata> {
  try {
    const brand = await getDomainBrand();
    const settings = await getSettings();
    const siteUrl = settings?.store_url?.replace(/\/+$/, '') || process.env.NEXT_PUBLIC_SITE_URL || '';
    const ogImage = settings.banner_url || settings.logo_url || '';
    const title = `Return & Exchange Policy | ${brand.name}`;
    const description = `Read our return and exchange policy at ${brand.name}. We offer easy exchanges and returns to ensure you have the best experience.`;
    return {
      // The root layout title template appends the brand — never append it here.
      title: stripBrandSuffix(title, brand.name),
      description,
      alternates: { canonical: `${siteUrl}/returns` },
      openGraph: { title, description, url: `${siteUrl}/returns`, type: 'website', images: ogImage ? [{ url: ogImage, width: 1200, height: 630, alt: brand.name }] : [] },
      twitter: { card: 'summary_large_image', title, description, images: ogImage ? [ogImage] : [] },
    };
  } catch {
    return { title: 'Return & Exchange Policy', description: 'Read our return and exchange policy.' };
  }
}


export default async function ReturnsPage() {
  const settings = await getSettings();
  const content = settings.return_policy_content || '<h3>Return & Exchange Policy</h3><p>We are currently updating our Return Policy. Please check back later or contact us directly on WhatsApp!</p>';

  // Check if string contains HTML tags
  const isHtml = /<[a-z][\s\S]*>/i.test(content);

  return (
    <div className="min-h-[60vh] bg-gray-50 dark:bg-[#0f0f1b] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto bg-white dark:bg-[#16162a] rounded-3xl border border-gray-150 dark:border-gray-800 p-8 sm:p-10 shadow-sm">
        <h1 className="text-3xl font-black text-gray-900 dark:text-white border-b border-gray-100 dark:border-gray-800 pb-4 mb-6">
          Return & Exchange Policy
        </h1>
        <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-gray-300">
          {isHtml ? (
            <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(content) }} />
          ) : (
            <div className="whitespace-pre-wrap">{content}</div>
          )}
        </div>
      </div>
    </div>
  );
}

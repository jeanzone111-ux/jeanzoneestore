'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { SocialProof } from '@/lib/types';
import { WhatsAppIcon, InstagramIcon, Play, ChevronDown } from '@/components/common/Icons';

interface ProofWallGridProps {
  socialProofs: SocialProof[];
  activeTab: string;
  sourceTypeLabel: Record<string, string>;
  onSelectProof: (index: number) => void;
  showReviews: boolean;
}

const PROOF_STEP = 8;

export default function ProofWallGrid({
  socialProofs,
  activeTab,
  sourceTypeLabel,
  onSelectProof,
}: ProofWallGridProps) {
  const initialCount = activeTab === 'all' ? 8 : 12;
  const [visibleCount, setVisibleCount] = useState(initialCount);

  useEffect(() => {
    setVisibleCount(activeTab === 'all' ? 8 : 12);
  }, [activeTab, socialProofs.length]);

  if (socialProofs.length === 0) return null;

  const displayedProofs = socialProofs.slice(0, visibleCount);
  const remainingCount = Math.max(0, socialProofs.length - displayedProofs.length);

  return (
    <div className="w-full min-w-0 space-y-5">
      {activeTab === 'all' && (
        <div className="flex items-center gap-2 mb-4">
          <div className="h-px flex-1 bg-gray-200/80 dark:bg-gray-800/80" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 flex-shrink-0 px-3">
            Customer Proof Wall ({socialProofs.length})
          </span>
          <div className="h-px flex-1 bg-gray-200/80 dark:bg-gray-800/80" />
        </div>
      )}

      {/* Dynamic responsive grid: compact 2-5 cols */}
      <div
        className={`grid gap-3 ${
          displayedProofs.length === 1
            ? 'grid-cols-1 max-w-[260px] mx-auto'
            : displayedProofs.length === 2
            ? 'grid-cols-2 max-w-[520px] mx-auto'
            : displayedProofs.length === 3
            ? 'grid-cols-2 sm:grid-cols-3 max-w-[780px] mx-auto'
            : displayedProofs.length === 4
            ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 max-w-[1040px] mx-auto'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
        }`}
      >
        {displayedProofs.map((proof, index) => {
          const isVideo = Boolean(
            ('media_type' in proof && (proof as unknown as { media_type: string }).media_type === 'video') ||
              proof.image_url?.endsWith('.mp4') ||
              proof.image_url?.endsWith('.webm')
          );
          const sourceName = sourceTypeLabel[proof.source_type] || proof.source_type;

          return (
            <div
              key={proof.id}
              className="group rounded-[14px] border border-gray-200/80 dark:border-gray-800/80 overflow-hidden hover:shadow-md transition-shadow flex flex-col justify-between"
              style={{ backgroundColor: 'var(--color-surface, #ffffff)' }}
            >
              <button
                type="button"
                className={`relative w-full ${
                  isVideo ? 'aspect-[9/16]' : 'aspect-[4/5]'
                } bg-neutral-900 dark:bg-black cursor-zoom-in overflow-hidden flex items-center justify-center text-left`}
                onClick={() => onSelectProof(index)}
                aria-label={`View proof ${index + 1}`}
              >
                <Image
                  src={proof.image_url}
                  alt=""
                  fill
                  loading="lazy"
                  className="object-cover blur-xl opacity-35 scale-110 pointer-events-none"
                  sizes="10vw"
                  aria-hidden="true"
                />

                <Image
                  src={proof.image_url}
                  alt={proof.caption || 'Customer feedback'}
                  fill
                  loading="lazy"
                  className="object-contain p-1.5 group-hover:scale-102 transition-transform duration-300 relative z-1"
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                />

                <div className="absolute bottom-2 left-2 z-10 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/80 text-white shadow-xs border border-white/10">
                  {proof.source_type === 'whatsapp' ? (
                    <WhatsAppIcon className="w-3 h-3 text-[#25D366] fill-current" />
                  ) : proof.source_type === 'instagram' ? (
                    <InstagramIcon className="w-3 h-3 text-[#ee2a7b]" />
                  ) : null}
                  <span>{sourceName}</span>
                </div>

                {isVideo && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/20 pointer-events-none">
                    <Play className="w-8 h-8 text-white fill-white/80 drop-shadow-md" />
                  </div>
                )}
              </button>

              <div className="p-2.5 flex-1 flex flex-col justify-between space-y-1">
                {proof.caption && (
                  <p className="text-[12.5px] leading-snug font-medium text-gray-700 dark:text-gray-300 line-clamp-2">
                    {proof.caption}
                  </p>
                )}

                {proof.linked_products && proof.linked_products.length > 0 && (
                  <div className="pt-0.5 flex items-center gap-1 truncate">
                    <span className="text-[10px] text-gray-400">&bull;</span>
                    {proof.linked_products[0].slug ? (
                      <Link
                        href={`/product/${proof.linked_products[0].slug}`}
                        className="text-[11px] font-bold text-[var(--color-primary,#e94560)] hover:underline truncate"
                      >
                        {proof.linked_products[0].name}
                      </Link>
                    ) : (
                      <span className="text-[11px] text-gray-400 truncate">
                        {proof.linked_products[0].name}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modern Load More Proofs (+N) Pill (matches PDP ReviewsList) */}
      {remainingCount > 0 && (
        <div className="flex flex-col items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PROOF_STEP)}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold border border-[var(--color-primary,#e94560)]/40 bg-white dark:bg-[#16162a] text-gray-900 dark:text-white hover:border-[var(--color-primary,#e94560)] hover:text-[var(--color-primary,#e94560)] shadow-xs hover:shadow-sm transition-all"
          >
            <span>Load More Proofs</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[var(--color-primary,#e94560)]/12 text-[var(--color-primary,#e94560)]">
              +{remainingCount}
            </span>
            <ChevronDown className="w-4 h-4 text-[var(--color-primary,#e94560)]" />
          </button>
          <span className="text-[11px] font-medium text-gray-400">
            Showing {displayedProofs.length} of {socialProofs.length} customer proofs
          </span>
        </div>
      )}
    </div>
  );
}

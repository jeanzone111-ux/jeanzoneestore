'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { HomepageSection, Review, SocialProof, GoogleReviewConfig } from '@/lib/types';
import StarRating from '../StarRating';
import { sanitizeReviewText } from '@/lib/utils/sanitizeReview';
import { SectionWrapper } from './SectionWrapper';
import { Check, Package, ArrowRight, ChevronLeft, ChevronRight, Edit, Star, ExternalLink } from '@/components/common/Icons';
import { isValidGoogleReviewUrl } from '@/components/store/reviews/ReviewPostSubmitScreen';
import ReviewImageLightbox, { ReviewLightboxData } from '@/app/(store)/reviews/components/ReviewImageLightbox';
import { getReviewInitials, getReviewAvatarColor } from '@/lib/utils/reviewAvatar';
import { getPresetImageUrl } from '@/lib/utils/imageUrl';

interface RecentReviewsSectionProps {
  section: HomepageSection;
  reviews: (Review & { productName?: string; productSlug?: string; productImage?: string })[];
  socialProofs?: SocialProof[];
  socialProofCount?: number;
  totalReviewsCount?: number;
  avgStoreRating?: number;
  googleReviewConfig?: GoogleReviewConfig;
}

const formatDate = (dateStr: string) => {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'Asia/Karachi',
    }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
};

/**
 * Seamless smooth infinite horizontal auto-scroller using requestAnimationFrame.
 * - Duplicates content once so when scrollLeft passes halfWidth it wraps seamlessly by -halfWidth (zero jump).
 * - Automatically pauses while user hovers, touches, or opens lightbox, and resumes smoothly after release.
 */
function useInfiniteAutoScroll(
  ref: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
  paused: boolean,
  pxPerSecond: number
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled || paused) return;

    let rafId = 0;
    let lastTs = performance.now();
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(now - lastTs, 64);
      lastTs = now;

      const half = el.scrollWidth / 2;
      if (half > el.clientWidth + 8) {
        carry += (pxPerSecond * dt) / 1000;
        if (carry >= 1) {
          const whole = Math.floor(carry);
          carry -= whole;
          el.scrollLeft += whole;
          if (el.scrollLeft >= half) {
            el.scrollLeft -= half;
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [ref, enabled, paused, pxPerSecond]);
}

export function RecentReviewsSection({
  section,
  reviews = [],
  socialProofs = [],
  socialProofCount = 0,
  totalReviewsCount: passedTotalCount,
  avgStoreRating: passedAvgRating,
  googleReviewConfig,
}: RecentReviewsSectionProps) {
  const showGoogleDirect =
    Boolean(googleReviewConfig?.enabled) &&
    Boolean(googleReviewConfig?.show_direct_button) &&
    isValidGoogleReviewUrl(googleReviewConfig?.google_review_url);
  const [lightboxData, setLightboxData] = useState<ReviewLightboxData | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isProofPaused, setIsProofPaused] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);
  const proofTrackRef = useRef<HTMLDivElement>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const proofPauseTimerRef = useRef<number | null>(null);

  const sectionSettings = section.settings || {};
  const sortMethod = (sectionSettings.sortMethod as string) || 'newest';
  const limit = (sectionSettings.limit as number) || 8;
  const showImages = sectionSettings.showImages !== false;
  const showViewAll = sectionSettings.showViewAll !== false;
  const reviewSource = (sectionSettings.reviewSource as 'both' | 'store' | 'proof') || 'both';
  const autoScroll = sectionSettings.autoScroll !== false;
  const manualReviewIds: string[] = (sectionSettings.manualReviewIds as string[]) || [];

  const approvedReviews = reviews.filter((r) => r.approved !== false);

  const displayTotalCount =
    (passedTotalCount && passedTotalCount > 0 ? passedTotalCount : approvedReviews.length) +
    socialProofCount;

  const averageStars = passedAvgRating && passedAvgRating > 0 ? passedAvgRating : 0;

  let sortedReviews: typeof reviews;
  if (sortMethod === 'manual' && manualReviewIds.length > 0) {
    sortedReviews = manualReviewIds
      .map((id) => reviews.find((r) => r.id === id))
      .filter((r): r is (typeof reviews)[0] => !!r);
  } else {
    sortedReviews = [...reviews];
    switch (sortMethod) {
      case 'oldest':
        sortedReviews.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
        break;
      case 'most_stars':
        sortedReviews.sort(
          (a, b) => b.rating - a.rating || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        break;
      case 'least_stars':
        sortedReviews.sort(
          (a, b) => a.rating - b.rating || new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        break;
      case 'newest':
      default:
        sortedReviews.sort((a, b) => {
          const aHasImg = (a.images && a.images.length > 0) || a.is_featured ? 1 : 0;
          const bHasImg = (b.images && b.images.length > 0) || b.is_featured ? 1 : 0;
          if (bHasImg !== aHasImg) return bHasImg - aHasImg;
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        });
        break;
    }
  }

  const displayReviews = sortedReviews.slice(0, limit);
  const showStoreBlock = reviewSource !== 'proof' && displayReviews.length > 0;
  const showProofBlock = reviewSource !== 'store' && socialProofs.length > 0;

  const shouldLoopReviews = displayReviews.length >= 2;
  const shouldLoopProofs = socialProofs.length >= 3;

  // Duplicate list once when looping so infinite scroll wraps with zero glitch
  const loopedReviews = shouldLoopReviews ? [...displayReviews, ...displayReviews] : displayReviews;
  const loopedProofs = shouldLoopProofs ? [...socialProofs, ...socialProofs] : socialProofs;

  useInfiniteAutoScroll(
    trackRef,
    autoScroll && showStoreBlock && shouldLoopReviews,
    isPaused || lightboxData !== null,
    28
  );

  useInfiniteAutoScroll(
    proofTrackRef,
    autoScroll && showProofBlock && shouldLoopProofs,
    isProofPaused || lightboxData !== null,
    24
  );

  const nudgeTrack = useCallback(
    (
      el: HTMLDivElement | null,
      direction: 'prev' | 'next',
      setPausedFn: React.Dispatch<React.SetStateAction<boolean>>,
      timerRef: React.MutableRefObject<number | null>,
      isLooped: boolean
    ) => {
      if (!el) return;
      setPausedFn(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);

      const card = el.firstElementChild as HTMLElement | null;
      const step = (card?.offsetWidth || 260) + 12;
      const half = isLooped ? el.scrollWidth / 2 : el.scrollWidth - el.clientWidth;

      if (direction === 'prev' && el.scrollLeft <= 10 && isLooped) {
        el.scrollLeft = half;
      } else if (direction === 'next' && el.scrollLeft >= half - 10 && isLooped) {
        el.scrollLeft = Math.max(0, el.scrollLeft - half);
      }

      el.scrollBy({ left: direction === 'next' ? step : -step, behavior: 'smooth' });

      timerRef.current = window.setTimeout(() => {
        setPausedFn(false);
      }, 2400);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current) window.clearTimeout(pauseTimerRef.current);
      if (proofPauseTimerRef.current) window.clearTimeout(proofPauseTimerRef.current);
    };
  }, []);

  if (!showStoreBlock && !showProofBlock) return null;

  const proofImages = socialProofs.map((p) => p.image_url).filter(Boolean);

  return (
    <SectionWrapper section={section}>
      {/* Compact Header */}
      <div className="text-center space-y-1.5 mb-5 md:mb-7 px-4">
        <span className="text-[10.5px] font-black uppercase tracking-widest text-[var(--color-primary,#e94560)] block">
          Customer Love &amp; Real Reviews
        </span>
        <h2 className="text-xl sm:text-3xl font-black uppercase tracking-tight text-gray-900 dark:text-white">
          {section.title || 'CUSTOMER REVIEWS'}
        </h2>
        <div className="flex flex-col items-center justify-center gap-0.5">
          <div className="flex items-center gap-1.5">
            <StarRating rating={averageStars} showText={false} starSize={15} />
            <span className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
              {averageStars > 0 ? `${averageStars.toFixed(1)} / 5.0` : 'No ratings yet'}
            </span>
          </div>
          <p className="text-[11px] sm:text-xs font-semibold text-gray-500 dark:text-gray-400">
            Based on {displayTotalCount.toLocaleString()} verified customer ratings
            {socialProofCount > 0 && ' (Verified + Proof Wall)'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/reviews?write=1"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold tracking-wide border border-[var(--color-primary,#e94560)]/50 text-[var(--color-primary,#e94560)] bg-white dark:bg-[#16162a] hover:bg-[var(--color-primary,#e94560)] hover:text-white hover:border-transparent shadow-xs transition-all duration-200 cursor-pointer"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Write a Review</span>
            </Link>
            {showGoogleDirect && (
              <a
                href={googleReviewConfig!.google_review_url!.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold tracking-wide border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] text-gray-800 dark:text-gray-100 hover:border-[var(--color-primary,#e94560)] hover:text-[var(--color-primary,#e94560)] shadow-xs transition-all duration-200 cursor-pointer"
              >
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                <span>Review us on Google</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* 1. Store Verified Reviews — Compact Infinite Smooth Carousel (Controls cleanly in sub-header, never over text) */}
      {showStoreBlock && (
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-[var(--color-primary,#e94560)]" />
              <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-gray-800 dark:text-gray-200">
                Verified Store Reviews
              </h3>
            </div>
            {displayReviews.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    nudgeTrack(trackRef.current, 'prev', setIsPaused, pauseTimerRef, shouldLoopReviews)
                  }
                  aria-label="Previous review"
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#1e1e36] border border-gray-200 dark:border-gray-700 shadow-xs flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-[var(--color-primary,#e94560)] hover:text-white hover:border-transparent transition-all"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    nudgeTrack(trackRef.current, 'next', setIsPaused, pauseTimerRef, shouldLoopReviews)
                  }
                  aria-label="Next review"
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#1e1e36] border border-gray-200 dark:border-gray-700 shadow-xs flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-[var(--color-primary,#e94560)] hover:text-white hover:border-transparent transition-all"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={trackRef}
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onTouchStart={() => setIsPaused(true)}
            onTouchEnd={() => {
              if (pauseTimerRef.current) window.clearTimeout(pauseTimerRef.current);
              pauseTimerRef.current = window.setTimeout(() => setIsPaused(false), 2000);
            }}
            className="flex gap-3 overflow-x-auto pb-2 pt-0.5 px-0.5 scrollbar-hide"
          >
            {loopedReviews.map((review, loopIdx) => {
              const reviewImages =
                showImages && review.images && review.images.length > 0
                  ? review.images
                  : review.screenshot_url
                  ? [review.screenshot_url]
                  : [];
              const productAvailable = !!(review.productSlug && review.productName);

              return (
                <div
                  key={`${review.id}-${loopIdx}`}
                  className="w-[248px] sm:w-[272px] md:w-[292px] shrink-0 flex flex-col justify-between p-3.5 rounded-2xl border border-gray-200/90 dark:border-gray-800/90 bg-white dark:bg-[#16162a] shadow-xs hover:shadow-md transition-shadow duration-200"
                >
                  <div className="space-y-2">
                    {/* Reviewer Header */}
                    <div className="flex items-start gap-2">
                      <div
                        className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-[10px] font-black text-white uppercase shadow-xs ${getReviewAvatarColor(
                          review.customer_name
                        )}`}
                      >
                        {getReviewInitials(review.customer_name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-extrabold text-xs text-gray-900 dark:text-white truncate">
                            {review.customer_name}
                          </span>
                          {review.is_verified_purchase && (
                            <span className="inline-flex items-center gap-0.5 text-[8px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-1.5 py-0.5 rounded-full shrink-0">
                              <Check className="w-2 h-2" />
                              Verified
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1.5 mt-0.5">
                          <StarRating rating={review.rating} showText={false} starSize={10} />
                          <span
                            className="text-[9.5px] font-semibold text-gray-400 dark:text-gray-500 shrink-0"
                            suppressHydrationWarning
                          >
                            {formatDate(review.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Linked Product Chip */}
                    {(productAvailable || review.productName) && (
                      <div>
                        {productAvailable ? (
                          <Link
                            href={`/product/${review.productSlug}`}
                            className="inline-flex items-center gap-1.5 bg-gray-50 dark:bg-white/5 border border-gray-200/80 dark:border-gray-800/80 rounded-lg pl-1 pr-2 py-0.5 hover:border-[var(--color-primary,#e94560)]/50 transition-colors max-w-full group"
                          >
                            <span className="relative w-6 h-6 rounded-md overflow-hidden bg-gray-100 dark:bg-gray-800 shrink-0">
                              {review.productImage ? (
                                <Image
                                  src={getPresetImageUrl(review.productImage, 'micro')}
                                  alt={review.productName || 'Product'}
                                  fill
                                  unoptimized
                                  loading="lazy"
                                  className="object-cover"
                                  sizes="24px"
                                />
                              ) : (
                                <span className="flex items-center justify-center w-full h-full">
                                  <Package className="w-3 h-3 text-gray-400" />
                                </span>
                              )}
                            </span>
                            <span className="text-[10.5px] font-bold text-gray-700 dark:text-gray-200 truncate group-hover:text-[var(--color-primary,#e94560)] transition-colors">
                              {review.productName}
                            </span>
                          </Link>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 text-[10.5px] font-bold rounded-lg bg-gray-100 dark:bg-white/5 text-gray-600 dark:text-gray-400">
                            {review.productName}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Comment */}
                    {review.comment && (
                      <p className="text-[11.5px] text-gray-700 dark:text-gray-300 leading-relaxed font-medium line-clamp-3">
                        &ldquo;{sanitizeReviewText(review.comment)}&rdquo;
                      </p>
                    )}
                  </div>

                  {/* Compact Review Photos */}
                  {reviewImages.length > 0 && (
                    <div className="pt-2 mt-2 border-t border-gray-100 dark:border-gray-800/60">
                      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                        {reviewImages.slice(0, 4).map((imgUrl, imgIdx) => (
                          <button
                            key={imgIdx}
                            type="button"
                            onClick={() =>
                              setLightboxData({
                                images: reviewImages,
                                currentIndex: imgIdx,
                                customerName: review.customer_name,
                                product: productAvailable
                                  ? {
                                      name: review.productName!,
                                      slug: review.productSlug!,
                                      image: review.productImage,
                                    }
                                  : undefined,
                              })
                            }
                            className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 shrink-0 border border-gray-200 dark:border-gray-700 hover:scale-[1.04] transition-transform cursor-zoom-in"
                            aria-label={`View photo ${imgIdx + 1} by ${review.customer_name}`}
                          >
                            <Image
                              src={getPresetImageUrl(imgUrl, 'card')}
                              alt={`Review by ${review.customer_name} - ${imgIdx + 1}`}
                              fill
                              unoptimized
                              loading="lazy"
                              sizes="56px"
                              className="object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Proof Wall Strip (WhatsApp / Manual Screenshots — compact smart cards + infinite glide) */}
      {showProofBlock && (
        <div
          className={`max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 ${
            showStoreBlock ? 'mt-6 pt-5 border-t border-gray-200/70 dark:border-gray-800/70' : ''
          }`}
        >
          <div className="flex items-center justify-between mb-2.5 px-1">
            <div>
              <span className="text-[9.5px] font-black uppercase tracking-widest text-[var(--color-primary,#e94560)] block">
                WhatsApp &amp; Manual Proofs
              </span>
              <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-gray-800 dark:text-gray-200">
                Customer Proof Wall
              </h3>
            </div>
            {socialProofs.length > 2 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    nudgeTrack(
                      proofTrackRef.current,
                      'prev',
                      setIsProofPaused,
                      proofPauseTimerRef,
                      shouldLoopProofs
                    )
                  }
                  aria-label="Previous proof"
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#1e1e36] border border-gray-200 dark:border-gray-700 shadow-xs flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-[var(--color-primary,#e94560)] hover:text-white hover:border-transparent transition-all"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    nudgeTrack(
                      proofTrackRef.current,
                      'next',
                      setIsProofPaused,
                      proofPauseTimerRef,
                      shouldLoopProofs
                    )
                  }
                  aria-label="Next proof"
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#1e1e36] border border-gray-200 dark:border-gray-700 shadow-xs flex items-center justify-center text-gray-700 dark:text-gray-200 hover:bg-[var(--color-primary,#e94560)] hover:text-white hover:border-transparent transition-all"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={proofTrackRef}
            onMouseEnter={() => setIsProofPaused(true)}
            onMouseLeave={() => setIsProofPaused(false)}
            onTouchStart={() => setIsProofPaused(true)}
            onTouchEnd={() => {
              if (proofPauseTimerRef.current) window.clearTimeout(proofPauseTimerRef.current);
              proofPauseTimerRef.current = window.setTimeout(() => setIsProofPaused(false), 2000);
            }}
            className="flex gap-2.5 overflow-x-auto pb-2 scrollbar-hide"
          >
            {loopedProofs.map((proof, loopIdx) => {
              const realIdx = loopIdx % socialProofs.length;
              const linked = proof.linked_products?.[0];
              return (
                <button
                  key={`${proof.id}-${loopIdx}`}
                  type="button"
                  onClick={() =>
                    setLightboxData({
                      images: proofImages,
                      currentIndex: realIdx,
                      customerName: proof.caption || 'Verified Customer Proof',
                      product: linked?.slug
                        ? {
                            name: linked.name,
                            slug: linked.slug,
                            image: linked.image,
                          }
                        : undefined,
                    })
                  }
                  className="group relative w-[126px] sm:w-[148px] aspect-[3/4] shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200/90 dark:border-gray-800 shadow-xs hover:shadow-md hover:border-[var(--color-primary,#e94560)]/60 transition-all duration-200 cursor-zoom-in text-left"
                  aria-label={proof.caption || `View customer proof ${realIdx + 1}`}
                >
                  <Image
                    src={getPresetImageUrl(proof.image_url, 'card')}
                    alt={proof.caption || `Customer proof ${realIdx + 1}`}
                    fill
                    unoptimized
                    loading="lazy"
                    sizes="148px"
                    className="object-cover group-hover:scale-[1.04] transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-2 pt-5">
                    <span className="inline-flex items-center gap-0.5 text-[8.5px] font-bold uppercase tracking-wider text-emerald-300">
                      <Check className="w-2.5 h-2.5" />
                      {proof.source_type || 'Proof'}
                    </span>
                    {proof.caption && (
                      <p className="text-[10px] font-semibold text-white line-clamp-1 mt-0.5">
                        {proof.caption}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* View All Reviews Button */}
      {showViewAll && (
        <div className="flex justify-center mt-6 md:mt-8 px-4">
          <Link
            href="/reviews"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold tracking-wide shadow-sm bg-[var(--btn-primary-bg,var(--color-primary,#e94560))] text-[var(--btn-primary-text,#ffffff)] hover:brightness-95 hover:shadow-md transition-all duration-200 cursor-pointer"
          >
            <span>View All Reviews ({displayTotalCount.toLocaleString()})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Review Image Lightbox Modal */}
      <ReviewImageLightbox
        open={lightboxData !== null}
        onClose={() => setLightboxData(null)}
        data={lightboxData}
        onNavigate={(newIdx) =>
          setLightboxData((prev) => (prev ? { ...prev, currentIndex: newIdx } : null))
        }
      />
    </SectionWrapper>
  );
}

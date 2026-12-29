'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import { Review } from '@/lib/types';
import StarRating from './StarRating';
import ReviewImageZoomModal from './ReviewImageZoomModal';
import { ChevronDown, MessageSquare, ZoomIn } from '@/components/common/Icons';
import { sanitizeReviewText } from '@/lib/utils/sanitizeReview';

const INITIAL_REVIEWS_LIMIT = 5;
const LOAD_MORE_STEP = 6;

function reviewHasPhotos(r: Review): boolean {
  return Boolean((Array.isArray(r.images) && r.images.length > 0) || r.screenshot_url);
}

interface ReviewsListProps {
  reviews: Review[];
  loading?: boolean;
}

export default function ReviewsList({ reviews, loading = false }: ReviewsListProps) {
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(INITIAL_REVIEWS_LIMIT);

  // Always show highest-rated reviews with customer photos first, then remaining by highest rating -> newest.
  const sortedReviews = useMemo(() => {
    return [...reviews].sort((a, b) => {
      const aRating = Number(a.rating) || 0;
      const bRating = Number(b.rating) || 0;
      const aTopPhoto = aRating >= 4 && reviewHasPhotos(a) ? 1 : 0;
      const bTopPhoto = bRating >= 4 && reviewHasPhotos(b) ? 1 : 0;
      if (bTopPhoto !== aTopPhoto) return bTopPhoto - aTopPhoto;
      if (bRating !== aRating) return bRating - aRating;
      const aPhoto = reviewHasPhotos(a) ? 1 : 0;
      const bPhoto = reviewHasPhotos(b) ? 1 : 0;
      if (bPhoto !== aPhoto) return bPhoto - aPhoto;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [reviews]);

  const visibleReviews = sortedReviews.slice(0, visibleCount);
  const remainingCount = Math.max(0, sortedReviews.length - visibleCount);

  const getInitials = (name: string) => {
    const parts = name.trim().split(/\s+/);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const getAvatarColorClass = (name: string) => {
    const colors = [
      'bg-[#FF8B3D]', // Orange
      'bg-[#10b981]', // Green
      'bg-[#3b82f6]', // Blue
      'bg-[#8b5cf6]', // Purple
      'bg-[#e94560]', // Red
      'bg-[#06b6d4]', // Cyan
      'bg-[#f59e0b]'  // Amber
    ];
    let sum = 0;
    for (let i = 0; i < name.length; i++) {
      sum += name.charCodeAt(i);
    }
    return colors[sum % colors.length];
  };

  const formatDate = (dateStr: string) => {
    try {
      // Pinned timezone so SSR (UTC) and client (Asia/Karachi) match → avoids React #418.
      return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(dateStr));
    } catch { return dateStr; }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-[#16162a] animate-pulse flex gap-4"
          >
            <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
            <div className="flex-1 space-y-3">
              <div className="flex justify-between items-center">
                <div className="h-3.5 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-3 w-16 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
              <div className="h-3 w-28 bg-gray-200 dark:bg-gray-700 rounded" />
              <div className="space-y-2">
                <div className="h-3.5 w-full bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-3.5 w-5/6 bg-gray-200 dark:bg-gray-700 rounded" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div className="text-center py-10 px-4 border border-dashed border-gray-200 dark:border-gray-850 rounded-2xl bg-gray-50/30 dark:bg-[#16162a]/10 flex flex-col items-center justify-center space-y-2">
        <div className="p-3 bg-white dark:bg-[#16162a] rounded-xl border border-gray-100 dark:border-gray-800 text-gray-400">
          <MessageSquare className="h-6 w-6" />
        </div>
        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">No reviews yet</h4>
        <p className="text-xs text-gray-500 dark:text-gray-400">Be the first to share your experience with this product!</p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-4">
        {visibleReviews.map((review) => {
          const photoList = Array.isArray(review.images) && review.images.length > 0 
            ? review.images 
            : (review.screenshot_url ? [review.screenshot_url] : []);

          return (
            <div
              key={review.id}
              className="flex gap-4 p-4 rounded-xl border border-gray-150 dark:border-gray-850 bg-white dark:bg-[#16162a] shadow-sm text-gray-900 dark:text-white transition-colors duration-200"
            >
              {/* Avatar */}
              <div className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold text-white uppercase shadow-sm ${getAvatarColorClass(review.customer_name)}`}>
                {getInitials(review.customer_name)}
              </div>

              {/* Details */}
              <div className="flex-1 space-y-1.5 min-w-0">
                {/* Stars & Date */}
                <div className="flex items-center justify-between gap-4">
                  <StarRating rating={review.rating} showText={false} starSize={12} />
                  <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500" suppressHydrationWarning>
                    {formatDate(review.created_at)}
                  </span>
                </div>

                {/* Name & Badge */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-sm text-gray-950 dark:text-white">
                    {review.customer_name}
                  </span>
                  {review.is_verified_purchase && (
                    <div className="flex items-center gap-0.5 text-[9px] font-bold text-[#10b981] bg-[#10b981]/10 dark:bg-[#10b981]/15 px-1.5 py-0.5 rounded-full select-none">
                      <span className="text-[8px] font-bold">✓</span>
                      <span>Verified Buyer</span>
                    </div>
                  )}
                </div>

                {/* Review Comment */}
                {sanitizeReviewText(review.comment) && (
                  <p className="text-sm text-gray-700 dark:text-gray-350 leading-relaxed font-semibold pt-0.5">
                    {sanitizeReviewText(review.comment)}
                  </p>
                )}

                {/* Customer Photo Attachments */}
                {photoList.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    {photoList.map((imgUrl, imgIdx) => (
                      <button
                        key={imgIdx}
                        type="button"
                        onClick={() => setZoomImageUrl(imgUrl)}
                        className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 hover:opacity-90 transition-all cursor-pointer group"
                      >
                        <Image
                          src={imgUrl}
                          alt={`Customer photo ${imgIdx + 1}`}
                          fill
                          sizes="80px"
                          className="object-cover"
                        />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <ZoomIn className="w-4 h-4 text-white" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modern Load More / Collapse controls so customers can easily reach Related & Recently Viewed */}
      {sortedReviews.length > INITIAL_REVIEWS_LIMIT && (
        <div className="flex flex-col items-center gap-2 pt-5">
          {remainingCount > 0 ? (
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + LOAD_MORE_STEP)}
              className="group inline-flex items-center gap-2.5 px-6 py-2.5 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-[#16162a] hover:border-[var(--color-primary,#e94560)] hover:text-[var(--color-primary,#e94560)] text-gray-800 dark:text-gray-100 text-xs sm:text-sm font-semibold shadow-2xs hover:shadow-sm active:scale-[0.98] transition-all cursor-pointer"
            >
              <span>Load More Reviews</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-gray-300 group-hover:bg-[var(--color-primary,#e94560)]/10 group-hover:text-[var(--color-primary,#e94560)] transition-colors tabular-nums">
                +{remainingCount}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-gray-400 group-hover:text-[var(--color-primary,#e94560)] group-hover:translate-y-0.5 transition-all" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setVisibleCount(INITIAL_REVIEWS_LIMIT)}
              className="text-xs font-semibold text-gray-500 hover:text-[var(--color-primary,#e94560)] transition-colors cursor-pointer py-1"
            >
              Show fewer reviews
            </button>
          )}
          <span className="text-[11px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">
            Showing {visibleReviews.length} of {sortedReviews.length} reviews
          </span>
        </div>
      )}

      {/* Lightbox Modal */}
      <ReviewImageZoomModal
        isOpen={Boolean(zoomImageUrl)}
        imageUrl={zoomImageUrl || ''}
        onClose={() => setZoomImageUrl(null)}
      />
    </>
  );
}

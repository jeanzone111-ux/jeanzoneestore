'use client';

import React, { useState, useEffect } from 'react';
import { Review } from '@/lib/types';
import { MessageSquare, ChevronDown } from '@/components/common/Icons';
import Pagination from '@/components/common/Pagination';
import ReviewCard from './ReviewCard';
import { ReviewLightboxData } from './ReviewImageLightbox';

interface ReviewsListProps {
  loading: boolean;
  reviews: (Review & { productName?: string; productImage?: string; productSlug?: string })[];
  search: string;
  formatDate: (dateStr: string) => string;
  onImageClick: (data: ReviewLightboxData) => void;
  totalPages: number;
  page: number;
  totalReviews?: number;
  initialVisibleCount?: number;
  handlePageChange: (newPage: number) => void;
}

const LOAD_MORE_STEP = 6;

export default function ReviewsList({
  loading,
  reviews,
  search,
  formatDate,
  onImageClick,
  totalPages,
  page,
  totalReviews,
  initialVisibleCount = 6,
  handlePageChange,
}: ReviewsListProps) {
  const [visibleCount, setVisibleCount] = useState(initialVisibleCount);

  useEffect(() => {
    setVisibleCount(initialVisibleCount);
  }, [reviews, page, initialVisibleCount]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            className="h-44 rounded-2xl border border-gray-200/80 dark:border-gray-800/80 animate-pulse"
            style={{ backgroundColor: 'var(--color-surface, #ffffff)' }}
          />
        ))}
      </div>
    );
  }

  if (reviews.length === 0) {
    return (
      <div
        className="text-center py-14 px-4 rounded-2xl border border-gray-200/80 dark:border-gray-800/80 shadow-xs"
        style={{ backgroundColor: 'var(--color-surface, #ffffff)' }}
      >
        <MessageSquare className="w-11 h-11 mx-auto text-gray-300 dark:text-gray-600" />
        <h3 className="mt-3 text-base font-bold text-gray-900 dark:text-white">
          No reviews found
        </h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
          {search
            ? `No reviews matching "${search}". Try a different keyword.`
            : 'Be the first to share your experience with a review!'}
        </p>
      </div>
    );
  }

  const displayedReviews = reviews.slice(0, visibleCount);
  const remainingOnPage = Math.max(0, reviews.length - displayedReviews.length);
  const totalCount = totalReviews ?? reviews.length;

  return (
    <div className="space-y-6">
      <div
        className={`grid gap-4 sm:gap-5 ${
          displayedReviews.length === 1
            ? 'grid-cols-1 max-w-xl mx-auto'
            : displayedReviews.length === 2
            ? 'grid-cols-1 md:grid-cols-2 max-w-4xl mx-auto'
            : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {displayedReviews.map((review) => (
          <ReviewCard
            key={review.id}
            review={review}
            formatDate={formatDate}
            onImageClick={onImageClick}
          />
        ))}
      </div>

      {/* Modern Load More Reviews (+N) Pill (matches PDP ReviewsList) */}
      {remainingOnPage > 0 ? (
        <div className="flex flex-col items-center gap-1.5 pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + LOAD_MORE_STEP)}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold border border-[var(--color-primary,#e94560)]/40 bg-white dark:bg-[#16162a] text-gray-900 dark:text-white hover:border-[var(--color-primary,#e94560)] hover:text-[var(--color-primary,#e94560)] shadow-xs hover:shadow-sm transition-all"
          >
            <span>Load More Reviews</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-[var(--color-primary,#e94560)]/12 text-[var(--color-primary,#e94560)]">
              +{remainingOnPage}
            </span>
            <ChevronDown className="w-4 h-4 text-[var(--color-primary,#e94560)]" />
          </button>
          <span className="text-[11px] font-medium text-gray-400">
            Showing {displayedReviews.length} of {totalCount.toLocaleString()} reviews
          </span>
        </div>
      ) : (
        totalPages > 1 && (
          <div className="pt-2 flex justify-center">
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={handlePageChange}
            />
          </div>
        )
      )}
    </div>
  );
}

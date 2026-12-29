'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Review, Product } from '@/lib/types';
import StarRating from './StarRating';
import ReviewsList from './ReviewsList';
import ReviewForm from './ReviewForm';
import { buildRatingDistribution, getRatingPercentages } from '@/lib/utils/ratingStats';

interface ProductReviewsProps {
  product: Product;
  reviews: Review[];
  averageRating: { average: number; count: number };
  socialProofCount?: number;
}

export default function ProductReviews({
  product,
  reviews,
  averageRating,
  socialProofCount = 0,
}: ProductReviewsProps) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleReviewSubmitted = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  const distribution = buildRatingDistribution(
    reviews.map((review) => review.rating),
    socialProofCount
  );
  const percentages = getRatingPercentages(distribution);

  const displayRating =
    averageRating && averageRating.count > 0
      ? averageRating.average
      : (product.rating ?? 0);
  const displayCount =
    (averageRating ? averageRating.count : (product.reviews_count ?? 0)) + socialProofCount;

  return (
    <div className="space-y-8 pt-8 border-t border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-white dark:bg-[#16162a] p-6 md:p-8 rounded-2xl border border-gray-150 dark:border-gray-800/80 shadow-sm transition-colors duration-200">
        
        {/* Left: Scorecard info */}
        <div className="flex flex-col items-center md:items-start text-center md:text-left space-y-1.5 min-w-[160px]">
          <h3 className="text-sm font-bold uppercase tracking-wider text-gray-405 text-gray-400">Customer Reviews</h3>
          <div className="flex items-baseline gap-1.5">
            <span className="text-4xl font-extrabold tracking-tight text-gray-950 dark:text-white">
              {displayRating > 0 ? displayRating.toFixed(1) : '—'}
            </span>
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">out of 5</span>
          </div>
          <StarRating rating={displayRating} showText={false} starSize={18} />
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
            Based on {displayCount} {displayCount === 1 ? 'rating' : 'ratings'}
          </span>
          {socialProofCount > 0 && (
            <span className="text-[10px] font-medium text-gray-400">(Includes Verified + Proof Wall)</span>
          )}
        </div>

        {/* Middle: Bars */}
        <div className="flex-1 max-w-sm space-y-2 w-full">
          {([5, 4, 3, 2, 1] as const).map((starNum) => {
            const pct = percentages[starNum] ?? 0;
            return (
              <div key={starNum} className="flex items-center text-xs font-semibold text-gray-600 dark:text-gray-300">
                <span className="w-10 text-right">{starNum} star</span>
                <div className="flex-1 mx-3 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-left text-gray-450 dark:text-gray-500">{pct}%</span>
              </div>
            );
          })}
        </div>

        {/* Right: Write Review Button */}
        <div className="flex items-center justify-center pt-2 md:pt-0">
          <button
            onClick={() => setShowForm(!showForm)}
            className="flex items-center gap-2 px-5 py-3 rounded-xl border border-gray-200 dark:border-gray-850 bg-white dark:bg-transparent hover:bg-gray-50 dark:hover:bg-white/5 font-bold text-sm text-gray-800 dark:text-gray-200 transition-all duration-200 active:scale-95 shadow-sm cursor-pointer"
          >
            <span>Write a review</span>
          </button>
        </div>
      </div>

      {/* Form collapse/expand */}
      {showForm && (
        <div className="max-w-2xl mx-auto bg-white dark:bg-[#16162a] p-6 rounded-2xl border border-gray-200 dark:border-gray-850 shadow-md">
          <div className="flex justify-between items-center mb-4 border-b border-gray-100 dark:border-gray-800 pb-2">
            <h4 className="text-sm font-bold uppercase tracking-wider text-gray-500">Share your experience</h4>
            <button
              onClick={() => setShowForm(false)}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer p-1 text-xs font-bold uppercase"
            >
              Cancel
            </button>
          </div>
          <ReviewForm
            productId={product.id}
            productName={product.name}
            onReviewSubmitted={handleReviewSubmitted}
            onDone={() => setShowForm(false)}
          />
        </div>
      )}

      {/* Reviews List */}
      <div className="space-y-4">
        <ReviewsList reviews={reviews} loading={isPending} />
      </div>

      {/* View All Reviews link */}
      <div className="w-full mt-4 flex justify-start items-center">
        <Link
          href="/reviews"
          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-500 hover:text-orange-600 hover:underline transition-colors"
        >
          <span>↗</span>
          <span>View All Reviews</span>
        </Link>
      </div>
    </div>
  );
}

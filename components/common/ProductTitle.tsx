import React from 'react';
import { cn } from '@/lib/utils';
import { getSharedTitleClampClass } from '@/lib/utils/styles';

type ProductTitleTag = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'div' | 'span' | 'p';

export interface ProductTitleProps {
  title: string;
  /** Store setting `title_line_limit` — '1' | '2' | 'none'. */
  titleLineLimit?: string | number | null;
  as?: ProductTitleTag;
  className?: string;
}

/**
 * Shared compact product-title renderer (SSOT) for cart, checkout summary,
 * order success/tracking and account orders. Applies the merchant's
 * `title_line_limit` via `getSharedTitleClampClass` so long names never push
 * prices out of their column and stay consistent with product cards.
 */
export default function ProductTitle({
  title,
  titleLineLimit,
  as = 'h3',
  className,
}: ProductTitleProps) {
  const Tag = as;
  const clampClass = getSharedTitleClampClass(titleLineLimit ?? '2');
  return (
    <Tag className={cn('product-title product-title-clean break-words', clampClass, className)} title={title}>
      {title}
    </Tag>
  );
}

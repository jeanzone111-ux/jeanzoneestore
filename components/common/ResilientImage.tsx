'use client';

import React, { useState } from 'react';
import Image, { type ImageProps } from 'next/image';

interface ResilientImageProps extends Omit<ImageProps, 'src'> {
  src: string;
  fallbackSrc?: string;
}

function withCacheBuster(url: string): string {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}_r=1`;
}

/**
 * Shared storefront `<Image>` wrapper with 3-stage recovery:
 * 1) `src` (edge-resized) -> 2) `fallbackSrc` (raw origin) -> 3) cache-busted retry.
 */
const ResilientImage = React.forwardRef<HTMLImageElement, ResilientImageProps>(function ResilientImage(
  { src, fallbackSrc, alt, onError, ...rest },
  ref
) {
  const [state, setState] = useState<{ src: string; stage: 0 | 1 | 2 | 3 }>({ src, stage: 0 });
  const stage = state.src === src ? state.stage : 0;

  const hasFallback = Boolean(fallbackSrc && fallbackSrc !== src);
  const rawBase = hasFallback && fallbackSrc ? fallbackSrc : src;

  const effectiveSrc =
    stage === 0 ? src : stage === 1 && hasFallback && fallbackSrc ? fallbackSrc : withCacheBuster(rawBase);

  return (
    <Image
      ref={ref}
      {...rest}
      alt={alt}
      src={effectiveSrc}
      onError={(e) => {
        if (stage === 0) {
          setState({ src, stage: hasFallback ? 1 : 2 });
          return;
        }
        if (stage === 1) {
          setState({ src, stage: 2 });
          return;
        }
        if (stage === 2) {
          setState({ src, stage: 3 });
        }
        onError?.(e);
      }}
    />
  );
});

export default ResilientImage;

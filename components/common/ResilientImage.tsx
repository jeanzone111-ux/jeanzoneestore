'use client';

import React, { useState } from 'react';
import Image, { type ImageProps } from 'next/image';

interface ResilientImageProps extends Omit<ImageProps, 'src'> {
  src: string;
  fallbackSrc?: string;
}

/**
 * Shared storefront `<Image>` wrapper with automatic `onError` fallback to the
 * raw origin URL when an edge-resized `/cdn-cgi/image/...` URL fails to decode.
 */
export default function ResilientImage({
  src,
  fallbackSrc,
  alt,
  onError,
  ...rest
}: ResilientImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const effectiveSrc =
    failedSrc === src && fallbackSrc && fallbackSrc !== src ? fallbackSrc : src;

  return (
    <Image
      {...rest}
      alt={alt}
      src={effectiveSrc}
      onError={(e) => {
        if (fallbackSrc && fallbackSrc !== src && failedSrc !== src) {
          setFailedSrc(src);
        }
        onError?.(e);
      }}
    />
  );
}

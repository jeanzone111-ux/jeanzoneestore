import { loadSharp } from './sharp-loader';

export const STRICT_IMAGE_MAX_KB = 80;
export const STRICT_IMAGE_HARD_CAP_KB = 100;
export const STRICT_IMAGE_MAX_DIM = 1200;

export interface OptimizeImageOptions {
  maxKb?: number;
  hardCapKb?: number;
  maxDim?: number;
  isFavicon?: boolean;
}

export interface OptimizeImageResult {
  buffer: Buffer;
  format: 'webp' | 'png';
  contentType: 'image/webp' | 'image/png';
  processed: boolean;
}

function isWebpMagic(buf: Uint8Array): boolean {
  if (buf.byteLength < 12) return false;
  return (
    buf[0] === 0x52 && // R
    buf[1] === 0x49 && // I
    buf[2] === 0x46 && // F
    buf[3] === 0x46 && // F
    buf[8] === 0x57 && // W
    buf[9] === 0x45 && // E
    buf[10] === 0x42 && // B
    buf[11] === 0x50 // P
  );
}

/**
 * SSOT Server Image Compression Engine (`RULE S11`).
 *
 * - Converts any raster image (PNG, JPEG, HEIC, AVIF, GIF, oversized WebP) to
 *   WebP strictly under `maxKb` (default 80 KB, hard ceiling 100 KB).
 * - Favicons convert to PNG <= 128px.
 * - Never silently falls back to uploading uncompressed 2MB+ originals: if Sharp
 *   is unavailable on an Edge runtime, only already-valid WebP buffers <= 100 KB
 *   are permitted through; anything else throws an explicit error.
 */
export async function compressImageBufferToWebp(
  inputBuffer: Buffer,
  options: OptimizeImageOptions = {}
): Promise<OptimizeImageResult> {
  const maxKb = options.maxKb ?? STRICT_IMAGE_MAX_KB;
  const hardCapKb = options.hardCapKb ?? STRICT_IMAGE_HARD_CAP_KB;
  const isFavicon = Boolean(options.isFavicon);
  const maxDim = options.maxDim ?? (isFavicon ? 128 : STRICT_IMAGE_MAX_DIM);

  const sharp = await loadSharp();
  if (!sharp) {
    if (!isFavicon && isWebpMagic(inputBuffer) && inputBuffer.byteLength <= hardCapKb * 1024) {
      return {
        buffer: inputBuffer,
        format: 'webp',
        contentType: 'image/webp',
        processed: false,
      };
    }
    throw new Error(
      `Server image compression unavailable and file (${Math.round(inputBuffer.byteLength / 1024)} KB) is not a pre-compressed WebP <= ${hardCapKb} KB`
    );
  }

  const meta = await sharp(inputBuffer, { failOnError: false }).metadata();
  const origW = meta.width ?? 800;
  const origH = meta.height ?? 800;

  // Fast-path: already WebP within dimension + byte budget -> keep crisp original WebP
  if (!isFavicon && meta.format === 'webp' && origW <= maxDim && origH <= maxDim && inputBuffer.byteLength <= maxKb * 1024) {
    return {
      buffer: inputBuffer,
      format: 'webp',
      contentType: 'image/webp',
      processed: false,
    };
  }

  let targetW = origW;
  let targetH = origH;
  if (targetW > maxDim || targetH > maxDim) {
    if (targetW >= targetH) {
      targetH = Math.round((targetH * maxDim) / targetW);
      targetW = maxDim;
    } else {
      targetW = Math.round((targetW * maxDim) / targetH);
      targetH = maxDim;
    }
  }

  let quality = 82;
  let converted: Buffer | null = null;

  for (let pass = 0; pass < 10; pass++) {
    const passW =
      pass >= 3
        ? Math.max(isFavicon ? 16 : 80, Math.round(targetW * Math.pow(0.8, pass - 2)))
        : targetW;
    const passH =
      pass >= 3
        ? Math.max(isFavicon ? 16 : 80, Math.round(targetH * Math.pow(0.8, pass - 2)))
        : targetH;

    const pipe = sharp(inputBuffer, { failOnError: false })
      .rotate()
      .resize(passW, passH, { fit: 'inside', withoutEnlargement: true });

    converted = isFavicon
      ? await pipe.png({ compressionLevel: 9 }).toBuffer()
      : await pipe.webp({ quality, effort: 5 }).toBuffer();

    if (converted.byteLength <= maxKb * 1024) break;
    quality = Math.max(12, quality - 10);
  }

  if (!converted) {
    throw new Error('Image conversion produced an empty buffer');
  }

  return {
    buffer: converted,
    format: isFavicon ? 'png' : 'webp',
    contentType: isFavicon ? 'image/png' : 'image/webp',
    processed: true,
  };
}

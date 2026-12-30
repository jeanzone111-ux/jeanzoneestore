/**
 * Smart Image Compressor — Universal Format Support (Mobile + Desktop Crisp Quality)
 *
 * Strategy (in order — tries each until one succeeds):
 * 1. createImageBitmap(file)         — Fastest. Handles JPEG/PNG/WebP/GIF + HEIC on macOS/iOS
 * 2. ObjectURL → <img> → bitmap      — Uses OS-level decoder. Works for HEIC on macOS Chrome
 * 3. heic2any → bitmap (HEIC only)   — Pure WASM fallback for HEIC on Windows/Linux Chrome
 *
 * Mobile Safari & Sharpness Guard:
 * - Detects browsers where `canvas.toBlob('image/webp')` silently falls back to huge PNG (iOS Safari).
 *   In that case, exports a crisp JPEG (q=0.88) so the server Sharp pipeline encodes a crystal-clear WebP
 *   instead of crushing the photo down to a blurry 150px thumbnail.
 * - Never drops quality below 0.68 or shrinks below a crisp minimum dimension; server Sharp handles
 *   final optimal WebP encoding cleanly without double-compression blur.
 */

async function compressBitmapToWebP(
  source: ImageBitmap | HTMLImageElement,
  baseName: string,
  maxKb: number,
  maxDimOverride?: number
): Promise<File> {
  const MAX_DIM = maxDimOverride ?? (maxKb >= 160 ? 1920 : maxKb > 100 ? 1600 : 1400);
  const MIN_DIM = maxKb >= 160 ? 1280 : 900;

  const srcW = source instanceof ImageBitmap ? source.width : source.naturalWidth;
  const srcH = source instanceof ImageBitmap ? source.height : source.naturalHeight;

  let targetW = srcW;
  let targetH = srcH;
  if (targetW > MAX_DIM || targetH > MAX_DIM) {
    if (targetW >= targetH) {
      targetH = Math.round((targetH * MAX_DIM) / targetW);
      targetW = MAX_DIM;
    } else {
      targetW = Math.round((targetW * MAX_DIM) / targetH);
      targetH = MAX_DIM;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source as CanvasImageSource, 0, 0, targetW, targetH);

  if (source instanceof ImageBitmap) source.close();

  const toBlob = (mime: string, q: number): Promise<Blob | null> =>
    new Promise((res) => canvas.toBlob((b) => res(b), mime, q));

  const safeName = baseName.replace(/[^a-z0-9_\-]/gi, '_') || 'image';

  // Probe whether this browser truly encodes WebP (iOS Safari silently returns image/png!)
  const probe = await toBlob('image/webp', 0.86);
  const supportsWebp = Boolean(probe && probe.type === 'image/webp');

  if (!supportsWebp) {
    // Mobile Safari / unsupported WebP: export crisp high-quality JPEG and let server Sharp convert to crisp WebP
    const jpegBlob = await toBlob('image/jpeg', 0.88);
    if (!jpegBlob) {
      throw new Error(`Unable to process "${baseName}" on this browser`);
    }
    return new File([jpegBlob], `${safeName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  }

  if (probe && probe.size / 1024 <= maxKb) {
    return new File([probe], `${safeName}.webp`, { type: 'image/webp', lastModified: Date.now() });
  }

  // Gentle quality steps only — NEVER crush below 0.68 (prevents blurry/muddy mobile photos)
  const qualities = [0.84, 0.78, 0.72, 0.68];
  let bestBlob: Blob | null = probe;

  for (const q of qualities) {
    const blob = await toBlob('image/webp', q);
    if (!blob) break;
    bestBlob = blob;
    if (blob.size / 1024 <= maxKb) {
      return new File([blob], `${safeName}.webp`, { type: 'image/webp', lastModified: Date.now() });
    }
  }

  // At most 1 gentle resolution step (never below MIN_DIM so banners & product photos stay razor-sharp)
  const longest = Math.max(targetW, targetH);
  if (longest > MIN_DIM) {
    const scale = Math.max(MIN_DIM / longest, 0.8);
    const nextW = Math.round(targetW * scale);
    const nextH = Math.round(targetH * scale);
    const tmp = document.createElement('canvas');
    tmp.width = nextW;
    tmp.height = nextH;
    const tCtx = tmp.getContext('2d')!;
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'high';
    tCtx.drawImage(canvas, 0, 0, nextW, nextH);
    canvas.width = nextW;
    canvas.height = nextH;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, 0, 0);

    const resizedBlob = await toBlob('image/webp', 0.78);
    if (resizedBlob) {
      bestBlob = resizedBlob;
    }
  }

  if (!bestBlob) {
    throw new Error(`Unable to compress "${baseName}" into WebP`);
  }
  return new File([bestBlob], `${safeName}.webp`, { type: 'image/webp', lastModified: Date.now() });
}

function loadViaImg(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Browser cannot decode this image format'));
    };
    img.src = url;
  });
}

export async function compressImage(
  file: File,
  maxKb: number = 120,
  maxDimOverride?: number
): Promise<File> {
  if (typeof window === 'undefined') return file;

  const baseName = file.name.replace(/\.[^/.]+$/, '');

  // Strategy 1: createImageBitmap(file)
  try {
    const bitmap = await createImageBitmap(file);
    return await compressBitmapToWebP(bitmap, baseName, maxKb, maxDimOverride);
  } catch {
    // continue
  }

  // Strategy 2: ObjectURL → <img>
  try {
    const img = await loadViaImg(file);
    return await compressBitmapToWebP(img, baseName, maxKb, maxDimOverride);
  } catch {
    // continue
  }

  // Strategy 3: heic2any (HEIC/HEIF only)
  const isHeic =
    /\.(heic|heif)$/i.test(file.name) ||
    file.type === 'image/heic' ||
    file.type === 'image/heif';

  if (isHeic) {
    try {
      const heic2anyModule = await import('heic2any');
      const heic2any = heic2anyModule.default ?? heic2anyModule;
      const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      const img = await loadViaImg(blob as Blob);
      return await compressBitmapToWebP(img, baseName, maxKb, maxDimOverride);
    } catch (err) {
      throw new Error(
        `HEIC conversion failed for "${file.name}": ${err instanceof Error ? err.message : 'unsupported format'}`
      );
    }
  }

  throw new Error(`Unable to process "${file.name}". Please upload a valid JPG, PNG, WebP, or HEIC image.`);
}

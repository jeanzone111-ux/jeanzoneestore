import { createClient } from '@/lib/supabase/client';
import { compressImage } from '@/lib/utils/imageCompressor';

/**
 * Upload an image via the server-side Sharp API route (primary).
 * Falls back to client-side WebP conversion if API fails.
 *
 * Server-side handles ALL formats including HEIC/HEIF reliably via libvips.
 */
async function uploadViaServer(file: File, folder: string, type?: string): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);
  if (type) {
    formData.append('type', type);
  }

  const res = await fetch('/api/upload-image', {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Server upload failed: ${res.status}`);
  }

  const data = await res.json();
  return data.url as string;
}

/**
 * Client-side fallback: compress with canvas + upload directly to Supabase.
 * Used if the server API is unavailable.
 */
async function uploadViaClient(file: File, fileName: string): Promise<string> {
  if (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE) {
    throw new Error('Server upload failed under R2 mode — fallback to Supabase Storage is disabled');
  }
  if (process.env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE) {
    throw new Error('Server upload failed under VPS disk media mode — fallback to Supabase Storage is disabled');
  }
  const supabase = createClient();
  const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi|mkv|ogv)$/i.test(file.name);
  const rawOrCompressed = isVideo ? file : await compressImage(file, 80);

  const { error } = await supabase.storage
    .from('product-images')
    .upload(fileName, rawOrCompressed, { 
      contentType: file.type || (isVideo ? 'video/mp4' : 'image/webp'),
      upsert: true 
    });

  if (error) throw error;

  const { data } = supabase.storage.from('product-images').getPublicUrl(fileName);
  return data.publicUrl;
}

// ─── Public API ──────────────────────────────────────────────────────────────

export const uploadProductImage = async (
  file: File,
  productId: string
): Promise<string> => {
  try {
    // Primary: server-side Sharp conversion (supports HEIC natively)
    return await uploadViaServer(file, `products/${productId}`);
  } catch (serverErr) {
    console.warn('[storage] Server upload failed, trying client fallback:', serverErr);
    try {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-z0-9_\-]/gi, '_');
      const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi|mkv|ogv)$/i.test(file.name);
      const ext = isVideo ? (file.name.split('.').pop() || 'mp4') : 'webp';
      const fileName = `products/${productId}/${baseName}_${Date.now()}.${ext}`;
      return await uploadViaClient(file, fileName);
    } catch (clientErr) {
      console.error('[storage] uploadProductImage failed:', clientErr);
      throw clientErr;
    }
  }
};

export const uploadSettingsImage = async (
  file: File,
  type: 'logo' | 'favicon' | 'banner' | 'exit_intent' | 'size_chart'
): Promise<string> => {
  try {
    // Primary: server-side Sharp conversion
    return await uploadViaServer(file, `settings`, type);
  } catch (serverErr) {
    console.warn('[storage] Server upload failed, trying client fallback:', serverErr);
    try {
      const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-z0-9_\-]/gi, '_');
      const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|avi|mkv|ogv)$/i.test(file.name);
      const ext = isVideo ? (file.name.split('.').pop() || 'mp4') : 'webp';
      const fileName = `settings/${type}_${baseName}_${Date.now()}.${ext}`;
      return await uploadViaClient(file, fileName);
    } catch (clientErr) {
      console.error('[storage] uploadSettingsImage failed:', clientErr);
      throw clientErr;
    }
  }
};

export const deleteProductImage = async (url: string): Promise<void> => {
  try {
    const supabase = createClient();
    const path = url.split('/product-images/')[1];
    if (!path) return;
    const { error } = await supabase.storage.from('product-images').remove([path]);
    if (error) throw error;
  } catch (error) {
    console.error('[storage] deleteProductImage failed:', error);
    throw error;
  }
};

export const isOwnStorageUrl = (url: string) => {
  if (!url) return false;
  const cleanUrl = url.replace(/^https?:\/\//, '').toLowerCase();

  // 1. Check configured R2 Public Base (e.g. img.totvogue.pk)
  const r2Base = process.env.R2_PUBLIC_BASE || process.env.NEXT_PUBLIC_R2_PUBLIC_BASE;
  if (r2Base) {
    const cleanR2 = r2Base.replace(/^https?:\/\//, '').toLowerCase().replace(/\/+$/, '');
    if (cleanR2 && cleanUrl.startsWith(cleanR2)) return true;
  }

  // 1a. VPS disk media base (RULE VPS-STORAGE1) — e.g. https://img.<domain>
  const mediaBase = process.env.MEDIA_PUBLIC_BASE || process.env.NEXT_PUBLIC_MEDIA_PUBLIC_BASE;
  if (mediaBase) {
    const cleanMedia = mediaBase.replace(/^https?:\/\//, '').toLowerCase().replace(/\/+$/, '');
    if (cleanMedia && cleanUrl.startsWith(cleanMedia)) return true;
  }

  // 1b. Check current store's brand domain (e.g. img.totvogue.pk if brand is totvogue.pk)
  const brandDomain = process.env.NEXT_PUBLIC_BRAND_DOMAIN || process.env.NEXT_PUBLIC_SITE_URL;
  if (brandDomain) {
    const cleanBrand = brandDomain
      .replace(/^https?:\/\//, '')
      .toLowerCase()
      .replace(/\/+$/, '')
      .replace(/^www\./, '');
    if (cleanBrand && (cleanUrl.startsWith(`img.${cleanBrand}`) || cleanUrl.startsWith(cleanBrand))) {
      return true;
    }
  }

  // 2. Check configured Supabase URL for this specific project
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    const cleanSupabase = supabaseUrl.replace(/^https?:\/\//, '').toLowerCase().replace(/\/+$/, '');
    if (cleanSupabase && cleanUrl.startsWith(cleanSupabase) && cleanUrl.includes('/product-images/')) {
      return true;
    }
  }

  return false;
};

export const processImageUrl = async (url: string, prefix: string, folder: string = 'categories'): Promise<string> => {
  if (!url) return url;
  if (isOwnStorageUrl(url)) return url; // Already in our bucket

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Failed to fetch image');
    const blob = await res.blob();
    
    // Create a file from blob
    const ext = blob.type.split('/')[1] || 'jpg';
    const file = new File([blob], `${prefix}-${Date.now()}.${ext}`, { type: blob.type });
    
    // Route through server upload pipeline (handles WebP + R2 under S5 mode)
    return await uploadViaServer(file, folder);
  } catch (error) {
    console.error('Failed to download/upload image:', error);
    return url; // Fallback to original URL if upload fails
  }
};

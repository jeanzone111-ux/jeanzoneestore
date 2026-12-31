import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { uploadImageServer } from '@/lib/uploadImageServer';
import { getAISettings } from '@/lib/ai';
import { routeVision, extractKeys } from '@/lib/ai/router';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function POST(request: Request) {
  const _denied = await requireAdmin(request);
  if (_denied) return _denied;
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const bucket = (formData.get('bucket') as string) || 'product-images';
    const skipMediaLibrary = formData.get('skipMediaLibrary') === 'true';

    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    console.log(`[Media Upload API] Processing file: ${file.name}, size: ${file.size} bytes, skipMediaLibrary: ${skipMediaLibrary}`);

    if (skipMediaLibrary) {
      // Direct server-side upload — strictly compressed to WebP <= 80 KB (RULE S11)
      const { compressImageBufferToWebp } = await import('@/lib/platform/imageOptimize');
      const arrayBuffer = await file.arrayBuffer();
      const optimized = await compressImageBufferToWebp(Buffer.from(arrayBuffer));
      const timestamp = Date.now();
      const randomStr = Math.random().toString(36).substring(2, 7);
      const fileName = `review-photo-${timestamp}-${randomStr}.${optimized.format}`;
      const uint8Array = new Uint8Array(optimized.buffer);

      const { isR2UploadEnabled, uploadObjectToR2 } = await import('@/lib/platform/r2');
      if (isR2UploadEnabled()) {
        const r2 = await uploadObjectToR2({
          key: `product-images/${fileName}`,
          body: uint8Array,
          contentType: optimized.contentType,
        });
        if (!r2.ok) {
          throw new Error(`R2 upload failed: ${r2.error}`);
        }
        return NextResponse.json({ url: r2.url, success: true });
      }

      const { isLocalMediaEnabled, saveLocalMedia } = await import('@/lib/platform/localMedia');
      if (isLocalMediaEnabled()) {
        const saved = await saveLocalMedia({
          key: `${bucket}/${fileName}`,
          body: uint8Array,
        });
        if (!saved.ok || !saved.url) {
          throw new Error(`Media storage failed: ${saved.error || 'Unknown disk error'}`);
        }
        return NextResponse.json({ url: saved.url, success: true });
      }

      const { error: uploadErr } = await supabaseAdmin.storage
        .from(bucket)
        .upload(fileName, uint8Array, {
          cacheControl: 'public, max-age=31536000',
          contentType: optimized.contentType,
          upsert: false
        });

      if (uploadErr) throw uploadErr;

      const { data } = supabaseAdmin.storage
        .from(bucket)
        .getPublicUrl(fileName);

      return NextResponse.json({ url: data.publicUrl, success: true });
    }

    // 1. Process upload and convert to WebP
    const fileUrl = await uploadImageServer(file, bucket);

    // 2. Fetch media library record to get its ID
    const { data: mediaRecord, error: fetchError } = await supabaseAdmin
      .from('media_library')
      .select('*')
      .eq('file_url', fileUrl)
      .single();

    if (fetchError || !mediaRecord) {
      console.warn('[Media Upload API] Uploaded URL not found in media_library record:', fetchError);
      return NextResponse.json({ url: fileUrl, success: true });
    }

    // 3. Check if auto vision meta is enabled (gracefully handle missing settings)
    const isVideo = file.type.startsWith('video/') || 
                    ['mp4', 'mov', 'webm', 'ogg'].includes(file.name.split('.').pop()?.toLowerCase() || '');

    type MediaMeta = {
      alt_text?: string;
      seo_filename?: string;
      title?: string;
      description?: string;
      caption?: string;
    };
    let meta: MediaMeta | null = null;
    let aiProvider = '';
    let aiError: string | null = null;
    try {
      const settings = await getAISettings();
      if (settings.auto_media_ai && !isVideo) {
        console.log(`[Media Upload API] Auto Image AI is active. Analyzing: ${fileUrl}`);
        const keys = extractKeys(settings);

        if (Object.keys(keys.vision).length > 0) {
          const systemPrompt = `You are an expert Image SEO optimizer. Analyze the provided image and generate relevant SEO tags. Return ONLY a valid JSON object matching the requested schema. Do not include markdown code block wrappers or extra text.`;
          const userPrompt = `Analyze this image and return ONLY this JSON schema:
{
  "alt_text": "Highly descriptive, SEO-friendly ALT text focusing on clothing attributes, material, and color.",
  "seo_filename": "hyphen-separated-lowercase-filename.webp",
  "title": "Clean, descriptive title for the image.",
  "description": "A 100-150 words detailed description of what is visible in the image.",
  "caption": "A short, engaging caption for the image."
}`;

          const result = await routeVision(userPrompt, systemPrompt, fileUrl, keys.vision, settings.vision_model);
          aiProvider = result.provider;

          let cleanJson = result.result.trim();
          if (cleanJson.includes('```json')) cleanJson = cleanJson.split('```json')[1].split('```')[0].trim();
          else if (cleanJson.includes('```')) cleanJson = cleanJson.split('```')[1].split('```')[0].trim();
          meta = JSON.parse(cleanJson) as MediaMeta;

          if (meta) {
            await supabaseAdmin
              .from('media_library')
              .update({
                alt_text: meta.alt_text,
                seo_filename: meta.seo_filename,
                title: meta.title,
                description: meta.description,
                caption: meta.caption,
                ai_generated: true,
                updated_at: new Date().toISOString()
              })
              .eq('id', mediaRecord.id);
            console.log(`[Media Upload API] AI analysis complete via ${result.provider}/${result.model}`);
          }
        } else {
          console.warn('[Media Upload API] Auto vision enabled but no vision API keys configured');
        }
      }
    } catch (aiErr: unknown) {
      const aiMsg = aiErr instanceof Error ? aiErr.message : 'AI vision analysis failed';
      console.error('[Media Upload API] Auto Vision generation failed:', aiMsg);
      aiError = aiMsg;
    }

    const finalRecord = meta
      ? {
          ...mediaRecord,
          alt_text: meta.alt_text ?? mediaRecord.alt_text,
          seo_filename: meta.seo_filename ?? mediaRecord.seo_filename,
          title: meta.title ?? mediaRecord.title,
          description: meta.description ?? mediaRecord.description,
          caption: meta.caption ?? mediaRecord.caption,
          ai_generated: true,
        }
      : mediaRecord;

    return NextResponse.json({
      success: true,
      id: mediaRecord.id,
      url: fileUrl,
      media: finalRecord,
      ai_generated: !!meta,
      ai_error: aiError,
      aiProvider,
      meta: meta || {
        alt_text: mediaRecord.alt_text,
        seo_filename: mediaRecord.seo_filename,
        title: mediaRecord.title,
        description: mediaRecord.description,
        caption: mediaRecord.caption,
      }
    });
  } catch (error: unknown) {
    console.error('[Media Upload API] Upload failed:', error);
    const message = error instanceof Error ? error.message : 'Image upload failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Allow up to 60s for large file uploads + AI analysis

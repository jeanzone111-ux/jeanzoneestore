import { NextRequest, NextResponse } from 'next/server';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

let cachedS3: S3Client | null = null;
let cachedEndpoint = '';

function getR2Client(): { client: S3Client; bucket: string } | null {
  const accountId = (process.env.R2_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.R2_IMAGES_BUCKET || '').trim();
  const endpoint =
    (process.env.R2_ENDPOINT || '').trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  if (!cachedS3 || cachedEndpoint !== endpoint) {
    cachedS3 = new S3Client({
      region: 'auto',
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    });
    cachedEndpoint = endpoint;
  }

  return { client: cachedS3, bucket };
}

function guessContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'application/octet-stream';
}

/**
 * GET /api/r2/[...key]
 * Reads R2 objects directly through the S3 API so existing `https://img.totvogue.pk/...`
 * URLs in the database work seamlessly behind Caddy without Cloudflare Proxy.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key: rawSegments } = await context.params;
  if (!rawSegments || rawSegments.length === 0) {
    return NextResponse.json({ error: 'Missing object key' }, { status: 400 });
  }

  // Reject path traversal
  for (const seg of rawSegments) {
    if (seg === '..' || seg === '.' || seg.includes('\\')) {
      return NextResponse.json({ error: 'Invalid key' }, { status: 400 });
    }
  }

  const r2 = getR2Client();
  if (!r2) {
    return NextResponse.json({ error: 'R2 credentials not configured' }, { status: 503 });
  }

  const objectKey = rawSegments
    .map((s) => decodeURIComponent(s))
    .join('/')
    .replace(/^\/+/, '');

  const ifNoneMatch = req.headers.get('if-none-match');

  try {
    const res = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucket,
        Key: objectKey,
        ...(ifNoneMatch ? { IfNoneMatch: ifNoneMatch } : {}),
      })
    );

    const headers = new Headers();
    headers.set('Content-Type', res.ContentType || guessContentType(objectKey));
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    if (res.ETag) headers.set('ETag', res.ETag);
    if (res.ContentLength !== undefined) headers.set('Content-Length', String(res.ContentLength));
    headers.set('Access-Control-Allow-Origin', '*');

    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) {
      return NextResponse.json({ error: 'Empty object' }, { status: 404 });
    }

    return new NextResponse(Buffer.from(bytes), { status: 200, headers });
  } catch (err: unknown) {
    const meta = err as { $metadata?: { httpStatusCode?: number }; name?: string };
    if (meta?.$metadata?.httpStatusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
          ...(ifNoneMatch ? { ETag: ifNoneMatch } : {}),
        },
      });
    }
    if (meta?.$metadata?.httpStatusCode === 404 || meta?.name === 'NoSuchKey') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    console.error('[/api/r2] Error fetching object:', objectKey, err);
    return NextResponse.json({ error: 'Failed to read object from R2' }, { status: 502 });
  }
}

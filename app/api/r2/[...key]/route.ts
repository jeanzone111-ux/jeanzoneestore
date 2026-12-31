import { NextRequest, NextResponse } from 'next/server';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isLocalMediaEnabled } from '@/lib/platform/localMedia';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

let cachedS3: S3Client | null = null;
let cachedEndpoint = '';

function getDiskCacheDir(): string {
  return (process.env.R2_DISK_CACHE_DIR || '').trim();
}

function getCachePaths(cacheDir: string, objectKey: string): { dataPath: string; metaPath: string } {
  const hash = createHash('sha256').update(objectKey).digest('hex');
  const shardDir = path.join(cacheDir, hash.slice(0, 2));
  return {
    dataPath: path.join(shardDir, `${hash}.bin`),
    metaPath: path.join(shardDir, `${hash}.meta.json`),
  };
}

function normalizeEtag(tag: string | null | undefined): string {
  return (tag || '').replace(/^W\//, '').replace(/"/g, '').trim();
}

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

interface DiskCacheMeta {
  contentType: string;
  etag?: string;
  size: number;
}

async function readFromDiskCache(
  cacheDir: string,
  objectKey: string,
  ifNoneMatch: string | null
): Promise<NextResponse | null> {
  if (!cacheDir) return null;
  try {
    const { dataPath, metaPath } = getCachePaths(cacheDir, objectKey);
    const metaRaw = await fs.readFile(metaPath, 'utf8');
    const meta = JSON.parse(metaRaw) as DiskCacheMeta;

    if (ifNoneMatch && meta.etag && normalizeEtag(ifNoneMatch) === normalizeEtag(meta.etag)) {
      const now = new Date();
      fs.utimes(dataPath, now, now).catch(() => {});
      return new NextResponse(null, {
        status: 304,
        headers: {
          'Cache-Control': 'public, max-age=31536000, immutable',
          ETag: meta.etag,
          'Access-Control-Allow-Origin': '*',
          'X-Cache': 'HIT',
        },
      });
    }

    const buf = await fs.readFile(dataPath);
    const now = new Date();
    fs.utimes(dataPath, now, now).catch(() => {});

    const headers = new Headers();
    headers.set('Content-Type', meta.contentType || guessContentType(objectKey));
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    if (meta.etag) headers.set('ETag', meta.etag);
    headers.set('Content-Length', String(buf.length));
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Cache', 'HIT');
    return new NextResponse(buf, { status: 200, headers });
  } catch {
    return null;
  }
}

async function writeToDiskCache(
  cacheDir: string,
  objectKey: string,
  bytes: Uint8Array,
  meta: DiskCacheMeta
): Promise<void> {
  if (!cacheDir) return;
  try {
    const { dataPath, metaPath } = getCachePaths(cacheDir, objectKey);
    const shardDir = path.dirname(dataPath);
    await fs.mkdir(shardDir, { recursive: true });
    const tmpSuffix = `${process.pid}.${Date.now()}`;
    const dataTmp = `${dataPath}.${tmpSuffix}.tmp`;
    const metaTmp = `${metaPath}.${tmpSuffix}.tmp`;
    await fs.writeFile(dataTmp, bytes);
    await fs.rename(dataTmp, dataPath);
    await fs.writeFile(metaTmp, JSON.stringify(meta));
    await fs.rename(metaTmp, metaPath);
  } catch (err) {
    console.warn('[/api/r2] disk cache write skipped:', err instanceof Error ? err.message : err);
  }
}

async function readFromLocalMediaDisk(objectKey: string): Promise<NextResponse | null> {
  if (!isLocalMediaEnabled()) return null;
  const root = (process.env.MEDIA_ROOT || '').trim();
  if (!root) return null;
  try {
    const cleaned = objectKey.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
    if (!cleaned || cleaned.includes('..') || !/^[A-Za-z0-9/_.-]+$/.test(cleaned)) return null;
    const absPath = path.join(root, cleaned.split('/').join(path.sep));
    if (!path.normalize(absPath).startsWith(path.normalize(root))) return null;
    const buf = await fs.readFile(absPath);
    const headers = new Headers();
    headers.set('Content-Type', guessContentType(cleaned));
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('Content-Length', String(buf.length));
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Cache', 'DISK');
    return new NextResponse(buf, { status: 200, headers });
  } catch {
    return null;
  }
}

/**
 * GET /api/r2/[...key]
 * Reads objects from local disk (`MEDIA_ROOT`, when enabled), then VPS NVMe disk cache
 * (`R2_DISK_CACHE_DIR`, capped externally at 20 GB by vps-monitor.sh), then R2 S3 API.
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

  const objectKey = rawSegments
    .map((s) => decodeURIComponent(s))
    .join('/')
    .replace(/^\/+/, '');

  const ifNoneMatch = req.headers.get('if-none-match');
  const cacheDir = getDiskCacheDir();

  // 0. Direct VPS local-disk media (when MEDIA_ROOT / MEDIA_PUBLIC_BASE are configured)
  const localDiskRes = await readFromLocalMediaDisk(objectKey);
  if (localDiskRes) return localDiskRes;

  // 1. Fast VPS NVMe disk cache check (<2ms on hit, zero R2 API calls)
  const cachedRes = await readFromDiskCache(cacheDir, objectKey, ifNoneMatch);
  if (cachedRes) return cachedRes;

  // 2. Fallback to Cloudflare R2 S3 API
  const r2 = getR2Client();
  if (!r2) {
    return NextResponse.json({ error: 'R2 credentials not configured' }, { status: 503 });
  }

  try {
    const res = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucket,
        Key: objectKey,
        ...(ifNoneMatch ? { IfNoneMatch: ifNoneMatch } : {}),
      })
    );

    const contentType = res.ContentType || guessContentType(objectKey);
    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    if (res.ETag) headers.set('ETag', res.ETag);
    if (res.ContentLength !== undefined) headers.set('Content-Length', String(res.ContentLength));
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('X-Cache', 'MISS');

    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) {
      return NextResponse.json({ error: 'Empty object' }, { status: 404 });
    }

    // Populate NVMe cache asynchronously in background / wait only tiny write
    if (cacheDir && bytes.byteLength <= 25 * 1024 * 1024) {
      await writeToDiskCache(cacheDir, objectKey, bytes, {
        contentType,
        etag: res.ETag,
        size: bytes.byteLength,
      });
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
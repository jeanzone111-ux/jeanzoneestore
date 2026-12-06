/**
 * R2 object storage adapter — the ONLY place that talks to R2 directly.
 *
 * Works on Node and on Workers (aws4fetch is fetch-based, no SDK, no Node APIs
 * at module load time). Feature code calls these helpers; it never builds S3
 * URLs itself.
 *
 * Keys are prefix-preserving: `product-images/<folder>/<file>` matches the
 * public path `/storage/product-images/<folder>/<file>`, so old Supabase rows
 * keep working through the `/storage/*` rewrite (reversible mapping).
 */

import { AwsClient } from 'aws4fetch';

export interface R2Config {
  accountId: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBase: string;
}

function readConfig(): R2Config | null {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (process.env.R2_IMAGES_BUCKET || '').trim();
  const endpoint =
    (process.env.R2_ENDPOINT || '').trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  const publicBase = (process.env.R2_PUBLIC_BASE || '').trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !endpoint) return null;
  return { accountId, endpoint, accessKeyId, secretAccessKey, bucket, publicBase };
}

/**
 * Uploads to R2 only when explicitly switched on, so a half-configured
 * deployment keeps writing to the current backend instead of breaking uploads.
 */
export function isR2UploadEnabled(): boolean {
  return process.env.R2_UPLOAD_ENABLED === 'true' && readConfig() !== null;
}

export function r2PublicUrl(key: string): string | null {
  const config = readConfig();
  if (!config || !config.publicBase) return null;
  return `${config.publicBase.replace(/\/+$/, '')}/${key.replace(/^\/+/, '')}`;
}

export interface R2UploadInput {
  key: string;
  body: BodyInit | ArrayBuffer | Uint8Array;
  contentType: string;
  cacheControl?: string;
}

export type R2UploadResult =
  | { ok: true; key: string; url: string }
  | { ok: false; error: string };

async function toBytes(body: BodyInit | ArrayBuffer | Uint8Array): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  if (typeof body === 'string') {
    return new TextEncoder().encode(body);
  }
  const ab = await new Response(body as BodyInit).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Node 22 + Next.js patched `fetch(Request)` converts `Request.body` into a
 * chunked `ReadableStream` without `Content-Length`, which Cloudflare R2 rejects
 * with HTTP 411 MissingContentLength. Sending the signed PUT via `node:https`
 * guarantees an explicit `Content-Length` header in Node environments.
 */
async function putViaNodeHttp(
  targetUrl: string,
  headers: Record<string, string>,
  body: Uint8Array
): Promise<{ status: number; text: string }> {
  const parsed = new URL(targetUrl);
  const mod = parsed.protocol === 'http:' ? await import('node:http') : await import('node:https');

  return await new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = mod.request(
      parsed,
      {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Length': String(body.byteLength),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer | Uint8Array | string) => {
          chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.end(Buffer.from(body.buffer, body.byteOffset, body.byteLength));
  });
}

export async function uploadObjectToR2(input: R2UploadInput): Promise<R2UploadResult> {
  const config = readConfig();
  if (!config) return { ok: false, error: 'R2 is not configured' };

  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: 's3',
    region: 'auto',
  });

  const key = input.key.replace(/^\/+/, '');
  const url = `${config.endpoint}/${config.bucket}/${encodeURI(key)}`;

  try {
    const bodyBytes = await toBytes(input.body);
    const cacheControl = input.cacheControl || 'public, max-age=31536000, immutable';
    const contentLength = String(bodyBytes.byteLength);

    const signedRequest = await client.sign(url, {
      method: 'PUT',
      body: bodyBytes as BodyInit,
      headers: {
        'Content-Type': input.contentType,
        'Content-Length': contentLength,
        'Cache-Control': cacheControl,
      },
    });

    const signedHeaders: Record<string, string> = {};
    signedRequest.headers.forEach((value, headerKey) => {
      signedHeaders[headerKey] = value;
    });
    signedHeaders['content-length'] = contentLength;

    let status = 0;
    let detail = '';

    const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
    if (isNode) {
      const res = await putViaNodeHttp(signedRequest.url, signedHeaders, bodyBytes);
      status = res.status;
      detail = res.text;
    } else {
      const response = await fetch(signedRequest.url, {
        method: 'PUT',
        headers: signedHeaders,
        body: bodyBytes as BodyInit,
      });
      status = response.status;
      detail = await response.text().catch(() => '');
    }

    if (status < 200 || status >= 300) {
      return { ok: false, error: `R2 PUT ${status} ${detail}`.trim() };
    }

    return { ok: true, key, url: r2PublicUrl(key) || `/storage/${key}` };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'R2 upload failed',
    };
  }
}

import { mkdir, writeFile, unlink, stat } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';

/**
 * VPS local-disk media adapter — the ONLY place that writes uploads to the
 * store's own server disk (RULE VPS-STORAGE1).
 *
 * Enabled when `MEDIA_ROOT` is set (VPS / Docker with a mounted volume).
 * Supabase Storage stays banned in this mode and is never used as a fallback.
 *
 * Layout: `<MEDIA_ROOT>/<bucket>/<yyyymm>/<file>.webp`
 * Public URL: `<MEDIA_PUBLIC_BASE>/<bucket>/<yyyymm>/<file>.webp`
 *   → served by Caddy `file_server` (immutable), never by Next.js.
 */

export interface LocalMediaConfig {
  root: string;
  publicBase: string;
}

function readConfig(): LocalMediaConfig | null {
  const root = (process.env.MEDIA_ROOT || '').trim();
  const publicBase = (process.env.MEDIA_PUBLIC_BASE || '').trim().replace(/\/+$/, '');
  if (!root || !publicBase) return null;
  return { root, publicBase };
}

/** Local-disk media mode is ON only when both env values are set. */
export function isLocalMediaEnabled(): boolean {
  return readConfig() !== null;
}

export function localMediaPublicUrl(key: string): string {
  const config = readConfig();
  if (!config) return '';
  return `${config.publicBase}/${normalizeKey(key)}`;
}

/** Rejects traversal / absolute paths — a bad key must never escape MEDIA_ROOT. */
function normalizeKey(key: string): string {
  const cleaned = (key || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .trim();
  if (!cleaned || cleaned.includes('..') || !/^[A-Za-z0-9/_.-]+$/.test(cleaned)) {
    throw new Error(`Invalid media key: ${key}`);
  }
  return cleaned;
}

export interface LocalMediaWriteResult {
  ok: boolean;
  key?: string;
  url?: string;
  bytes?: number;
  error?: string;
}

/**
 * Writes bytes under MEDIA_ROOT. Fails loudly (RULE S10/S11: no silent fallback
 * to Supabase Storage when the local backend is the configured one).
 */
export async function saveLocalMedia(params: {
  key: string;
  body: Uint8Array;
}): Promise<LocalMediaWriteResult> {
  const config = readConfig();
  if (!config) return { ok: false, error: 'Local media is not configured (MEDIA_ROOT / MEDIA_PUBLIC_BASE)' };

  try {
    const key = normalizeKey(params.key);
    const absPath = join(config.root, key.split('/').join(sep));
    // Defence in depth: the resolved path must stay inside the media root.
    if (!normalize(absPath).startsWith(normalize(config.root))) {
      return { ok: false, error: 'Resolved path escapes MEDIA_ROOT' };
    }
    await mkdir(dirname(absPath), { recursive: true });
    await writeFile(absPath, params.body);
    return {
      ok: true,
      key,
      url: `${config.publicBase}/${key}`,
      bytes: params.body.byteLength,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Local media write failed' };
  }
}

/** Best-effort delete; never throws (callers log). */
export async function deleteLocalMedia(key: string): Promise<boolean> {
  const config = readConfig();
  if (!config) return false;
  try {
    const absPath = join(config.root, normalizeKey(key).split('/').join(sep));
    const info = await stat(absPath).catch(() => null);
    if (!info) return false;
    await unlink(absPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * SSOT detector for deployment chunk/skew errors across all stores.
 * Matches genuine dynamic chunk failures AND webpack stale-manifest
 * "Cannot read properties of undefined (reading 'call')" crashes during rolling deploys.
 * Used by both ChunkErrorListener (window) and app/error.tsx (React Error Boundary).
 */
export function isChunkLoadError(input: {
  name?: string | null;
  message?: string | null;
  stack?: string | null;
} | unknown): boolean {
  if (!input) return false;
  const err = (typeof input === 'object' ? input : { message: String(input) }) as {
    name?: string | null;
    message?: string | null;
    stack?: string | null;
  };
  const name = (err.name || '').toLowerCase();
  const msg = (err.message || '').toLowerCase();
  const stack = (err.stack || '').toLowerCase();

  if (
    name === 'chunkloaderror' ||
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('failed to load chunk') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('loading css chunk') ||
    msg.includes('importing a module script failed')
  ) {
    return true;
  }

  // Rolling-deploy webpack manifest skew: webpack runtime tries modules[id].call(...) where modules[id] is undefined
  const isUndefinedCall =
    msg.includes("cannot read properties of undefined (reading 'call')") ||
    (msg.includes('undefined is not an object') && msg.includes('.call'));

  if (isUndefinedCall && (stack.includes('webpack') || stack.includes('/_next/static/chunks/'))) {
    return true;
  }

  return false;
}

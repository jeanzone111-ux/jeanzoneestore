import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isAdminUser } from '@/lib/auth/admin';

/**
 * SINGLE SOURCE OF TRUTH for admin authorization on API routes + server actions.
 *
 * Authorization model (matches `/api/admin/login`): a request is "admin" when it
 * carries a valid Supabase Auth session cookie AND the session email is in the
 * `NEXT_PUBLIC_ADMIN_EMAIL` allow-list. If no allow-list is configured, any
 * authenticated Supabase user is treated as admin (single-tenant fallback).
 *
 * NEVER hand-roll an inline `getUser()`/email check in a route again — call
 * `requireAdmin(req)` at the top of every privileged handler:
 *
 *   export async function POST(req: Request) {
 *     const denied = await requireAdmin(req);
 *     if (denied) return denied;              // 401/403 short-circuit
 *     ...privileged work...
 *   }
 */

/** Returns the authenticated admin user, or null if not signed in / not allow-listed. */
export async function getAdminUser() {
  try {
    const supabase = await createClient();

    // Fast path: verify signed JWT claims locally first when unexpired so
    // concurrent /api/admin/* calls never trigger a 409 refresh storm on /auth/v1/user.
    const claimsFn = (supabase.auth as unknown as {
      getClaims?: () => Promise<{ data?: { claims?: Record<string, unknown> } | null; error?: unknown }>;
    }).getClaims;

    if (typeof claimsFn === 'function') {
      try {
        const { data: claimsData } = await claimsFn.call(supabase.auth);
        const claims = claimsData?.claims;
        const exp = typeof claims?.exp === 'number' ? claims.exp : 0;
        if (claims && exp * 1000 > Date.now() + 30_000) {
          const candidate = {
            id: typeof claims.sub === 'string' ? claims.sub : undefined,
            email: typeof claims.email === 'string' ? claims.email : null,
            app_metadata: (claims.app_metadata as Record<string, unknown> | undefined) ?? null,
          };
          return isAdminUser(candidate) ? candidate : null;
        }
      } catch {
        // Fall through to getUser()
      }
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    // SSOT: lib/auth/admin.ts — DB role first, env allow-list fallback.
    return isAdminUser(user) ? user : null;
  } catch {
    return null;
  }
}

/**
 * Route guard. Returns a `NextResponse` (401/403) to return early when the caller
 * is not an admin, or `null` when authorized (continue).
 *
 * Trusted server-to-server callers (Supabase webhooks, internal jobs) may instead
 * present the `x-revalidate-secret` header matching `REVALIDATE_SECRET`.
 */
export async function requireAdmin(req?: Request): Promise<NextResponse | null> {
  const user = await getAdminUser();
  if (user) return null;

  if (req) {
    const secret = req.headers.get('x-revalidate-secret');
    if (secret && process.env.REVALIDATE_SECRET && secret === process.env.REVALIDATE_SECRET) {
      return null;
    }
  }

  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

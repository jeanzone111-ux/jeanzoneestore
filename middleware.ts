import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isAdminUser } from '@/lib/auth/admin';
import { checkRateLimit, extractClientIp } from '@/lib/security/rateLimit';
import {
  isAdminWorkerEntry,
  isBlockedOnStoreWorker,
  resolveWorkerRole,
} from '@/lib/config/worker-role';

// Global /api/* protection (first wall, per IP, in-memory single-process on VPS).
// Route handlers keep their stricter per-route budgets (RULE ABUSE2); this closes
// every other public API route + obvious floods with a 429 + Retry-After.
const API_GLOBAL_LIMIT = { max: 240, windowMs: 60_000 };

const API_STRICT_LIMITS: Array<{ name: string; match: (path: string, method: string) => boolean; max: number; windowMs: number }> = [
  { name: 'login', match: (p, m) => p === '/api/admin/login' && m === 'POST', max: 10, windowMs: 60_000 },
  { name: 'contact', match: (p) => p === '/api/contact', max: 10, windowMs: 60_000 },
  { name: 'review', match: (p) => p === '/api/reviews/submit', max: 10, windowMs: 60_000 },
  { name: 'checkout', match: (p) => p === '/api/checkout', max: 20, windowMs: 60_000 },
  { name: 'track', match: (p) => p === '/api/track', max: 60, windowMs: 60_000 },
  {
    name: 'share',
    match: (p) => p.startsWith('/api/cart/share') || p.startsWith('/api/wishlist/share') || p.includes('/restore'),
    max: 30,
    windowMs: 60_000,
  },
];

function enforceApiRateLimit(req: NextRequest, pathname: string): NextResponse | null {
  if (!pathname.startsWith('/api/')) return null;
  const ip = extractClientIp((name) => req.headers.get(name));
  const method = req.method.toUpperCase();

  const checks: Array<{ key: string; max: number; windowMs: number }> = [
    { key: `mw:api:${ip}`, ...API_GLOBAL_LIMIT },
  ];
  for (const rule of API_STRICT_LIMITS) {
    if (rule.match(pathname, method)) checks.push({ key: `mw:${rule.name}:${ip}`, max: rule.max, windowMs: rule.windowMs });
  }

  for (const check of checks) {
    const rl = checkRateLimit(check.key, { max: check.max, windowMs: check.windowMs });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please try again later.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rl.retryAfter),
            'Cache-Control': 'no-store',
          },
        }
      );
    }
  }
  return null;
}

/**
 * Server-side gate for the admin UI.
 *
 * Before this existed there was NO route-level protection — `app/admin/layout.tsx`
 * is a client component with no auth check, so unauthenticated users could load
 * the admin shell. API routes are separately guarded by `lib/auth/requireAdmin`;
 * this middleware adds the UI-level gate (defense in depth) + refreshes the
 * Supabase session cookie on admin navigations.
 *
 * FAIL-CLOSED: any error, or no valid session, redirects to /admin/login. A
 * security gate must never fail open.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Google Site Verification auto-responder (e.g. /googleac32472c67f64130.html or /googleac32472c67f64130)
  if (/^\/google[a-z0-9]+(\.html)?$/i.test(pathname)) {
    const code = pathname.replace(/^\//, '').replace(/\.html$/, '');
    return new NextResponse(`google-site-verification: ${code}.html`, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=UTF-8',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  }

  // --- Global API rate limit (per IP, fail-closed 429 only when exceeded) ----
  const limited = enforceApiRateLimit(req, pathname);
  if (limited) return limited;

  // --- Worker role gate (universal separation) -------------------------------
  // WORKER_ROLE is set per deployment in the generated Wrangler config.
  // Unset (Vercel / local dev / single Worker) resolves to `all` → no change.
  const role = resolveWorkerRole({ host: req.headers.get('host') });

  // Admin Worker: the bare admin host belongs to the admin app.
  if (role === 'admin' && isAdminWorkerEntry(pathname)) {
    return NextResponse.redirect(new URL('/admin', req.url));
  }

  // Store Worker: the admin surface is not part of this deployment.
  if (role === 'store' && isBlockedOnStoreWorker(pathname)) {
    const notFound = new NextResponse(null, { status: 404 });
    notFound.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    return notFound;
  }

  const res = NextResponse.next();
  const isAdminSurface = pathname.startsWith('/admin') || pathname.startsWith('/api/admin');
  if (isAdminSurface) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.headers.set('Cache-Control', 'private, no-cache, no-store, max-age=0, must-revalidate');
  }

  // --- Canonical host is owned by EXACTLY ONE layer: the Vercel domain-level
  // redirect (apex -> www, matching NEXT_PUBLIC_SITE_URL=https://www.<domain>).
  // We deliberately do NOT emit any host redirect here. A previous www->apex
  // 301 in this file fought the Vercel apex->www redirect and produced an
  // infinite loop (ERR_TOO_MANY_REDIRECTS); the 301 also got cached hard by
  // Cloudflare/browsers. Single-owner canonicalization = no ping-pong.
  // See docs/agent-rules/18-multi-domain-rules.md. ---

  // Only guard the admin UI; never guard the login/auth pages or API (API uses requireAdmin).
  const isAdminUi =
    pathname.startsWith('/admin') &&
    !pathname.startsWith('/admin/login') &&
    !pathname.startsWith('/admin/forgot-password') &&
    !pathname.startsWith('/admin/reset-password');

  if (!isAdminUi) return res;

  const denyToLogin = (reason: string) => {
    const loginUrl = new URL('/admin/login', req.url);
    loginUrl.searchParams.set(reason === 'not_authorized' ? 'error' : 'redirect',
      reason === 'not_authorized' ? 'not_authorized' : pathname);
    const redirectRes = NextResponse.redirect(loginUrl);
    redirectRes.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    return redirectRes;
  };

  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return req.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              res.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    // Fast path: verify signed JWT claims locally first when unexpired so concurrent
    // admin requests (pages, Server Actions, /api/admin/counts) never trigger a
    // 409 "Too many concurrent token refresh requests" storm on /auth/v1/token.
    let user: { email?: string | null; app_metadata?: Record<string, unknown> | null } | null = null;
    const claimsFn = (supabase.auth as unknown as {
      getClaims?: () => Promise<{ data?: { claims?: Record<string, unknown> } | null; error?: unknown }>;
    }).getClaims;

    if (typeof claimsFn === 'function') {
      try {
        const { data: claimsData } = await claimsFn.call(supabase.auth);
        const claims = claimsData?.claims;
        const exp = typeof claims?.exp === 'number' ? claims.exp : 0;
        if (claims && exp * 1000 > Date.now() + 30_000) {
          user = {
            email: typeof claims.email === 'string' ? claims.email : null,
            app_metadata: (claims.app_metadata as Record<string, unknown> | undefined) ?? null,
          };
        }
      } catch {
        // Fall through to getUser()
      }
    }

    if (!user) {
      const { data: { user: fetchedUser }, error: userErr } = await supabase.auth.getUser();
      if (fetchedUser) {
        user = fetchedUser;
      } else {
        const errStatus = (userErr as { status?: number; code?: string } | null)?.status;
        const errCode = (userErr as { status?: number; code?: string } | null)?.code;
        // If another concurrent request just refreshed this token (409 conflict),
        // don't kill an active Server Action POST with a 307 redirect.
        if ((errStatus === 409 || errCode === 'conflict') && req.method === 'POST') {
          return res;
        }
        return denyToLogin('redirect');
      }
    }

    // Enforce the admin allow-list at the edge too (matches requireAdmin / login).
    // SSOT: lib/auth/admin.ts — DB role first, env allow-list fallback.
    if (!isAdminUser(user)) {
      return denyToLogin('not_authorized');
    }
  } catch (err) {
    // FAIL-CLOSED: on any unexpected error, send to login rather than exposing admin.
    console.warn('[middleware] admin auth check failed — denying:', err);
    return denyToLogin('redirect');
  }

  return res;
}

export const config = {
  // Middleware runs on the admin UI (auth gate + Supabase session refresh) and
  // on /api/* for the global per-IP rate limit. Storefront pages stay untouched
  // and there is no middleware-emitted host/redirect loop.
  //
  // `/` is included solely so the admin Worker can redirect the bare admin host
  // to /admin. In `all` mode (Vercel) it is a plain pass-through.
  matcher: ['/', '/admin', '/admin/:path*', '/api/:path*'],
};

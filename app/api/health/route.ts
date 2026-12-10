import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { STORE_SETTINGS_ID } from '@/lib/config/singleton-ids';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/health
 * Fast readiness/liveness probe for Blue-Green container deploys & Caddy health checks.
 * Pass `?deep=1` for pre/post-switch smoke verification of live Supabase connectivity.
 */
export async function GET(req: NextRequest) {
  const deep = req.nextUrl.searchParams.get('deep') === '1';
  const payload: Record<string, unknown> = {
    ok: true,
    status: 'healthy',
    commit: process.env.BUILD_COMMIT_SHA || 'local',
    timestamp: new Date().toISOString(),
  };

  if (deep) {
    try {
      const { error } = await supabaseAdmin
        .from('store_settings_public')
        .select('id')
        .eq('id', STORE_SETTINGS_ID)
        .maybeSingle();

      if (error) {
        return NextResponse.json(
          { ...payload, ok: false, status: 'degraded', db: 'error', error: error.message },
          { status: 503, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      payload.db = 'ok';
    } catch (err: unknown) {
      return NextResponse.json(
        {
          ...payload,
          ok: false,
          status: 'degraded',
          db: 'error',
          error: err instanceof Error ? err.message : 'Database check failed',
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' },
  });
}

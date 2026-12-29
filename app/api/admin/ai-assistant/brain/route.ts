import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import {
  getStoreCatalogProfile,
  invalidateAssistantCatalogCache,
} from '@/lib/ai/assistant-tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const refresh = req.nextUrl.searchParams.get('refresh') === '1';
    if (refresh) {
      invalidateAssistantCatalogCache();
    }
    const profile = await getStoreCatalogProfile();
    return NextResponse.json({
      profile,
      refreshed: refresh,
      cacheTtlSeconds: 300,
    });
  } catch (err) {
    console.error('[Admin AI Assistant Brain GET]:', err);
    return NextResponse.json(
      { error: 'Failed to load live Store Brain snapshot' },
      { status: 500 }
    );
  }
}

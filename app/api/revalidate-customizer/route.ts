import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { revalidateHomepage, revalidateTagSafe } from '@/lib/revalidate';

export const dynamic = 'force-dynamic';

/**
 * POST /api/revalidate-customizer
 * Targeted cache revalidation when Customizer is saved (homepage + settings tags only;
 * never blocks on a full Cloudflare zone wipe).
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    await revalidateTagSafe('settings');
    await revalidateTagSafe('homepage_sections');
    await revalidateHomepage();
    return NextResponse.json({ success: true, message: 'Customizer cache revalidated' });
  } catch (error: unknown) {
    console.error('[Revalidate Customizer] Error:', error);
    const message = error instanceof Error ? error.message : 'Failed to revalidate cache';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

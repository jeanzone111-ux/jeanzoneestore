import { NextResponse } from 'next/server';
import { getAdminUser } from '@/lib/auth/requireAdmin';
import { executeFullCachePurge } from '@/lib/services/cache-purge';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/admin/purge-cache
 * Same-origin admin endpoint for the header Purge button.
 * Immune to Next.js Server Action ID mismatches when an admin tab stays open across deploys.
 */
export async function POST() {
  const adminUser = await getAdminUser();
  if (!adminUser) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const data = await executeFullCachePurge();
    return NextResponse.json({ success: true, data });
  } catch (err: unknown) {
    console.error('[/api/admin/purge-cache] failed:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to purge cache' },
      { status: 500 }
    );
  }
}

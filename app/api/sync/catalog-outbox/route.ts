import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { flushPosCatalogOutbox } from '@/lib/services/inventory/catalog-sync';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** Retry queued e-store -> POS product events. Admin session or REVALIDATE_SECRET (cron). */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  let limit = 50;
  try {
    const body = (await req.json()) as { limit?: number };
    if (typeof body?.limit === 'number') limit = Math.max(1, Math.min(200, Math.floor(body.limit)));
  } catch { /* empty body -> default */ }
  const catalog = await flushPosCatalogOutbox(limit);
  return NextResponse.json({ ok: catalog.ok, catalog }, { status: catalog.ok ? 200 : 502 });
}

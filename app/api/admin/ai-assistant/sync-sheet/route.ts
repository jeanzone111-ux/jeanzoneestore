import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_KINDS = new Set(['instruction', 'qa', 'synonym', 'test_case']);

function toGoogleSheetCsvUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
      return null;
    }
    // Already a published CSV URL (/spreadsheets/d/e/.../pub?output=csv)
    if (parsed.pathname.includes('/pub') && parsed.searchParams.get('output') === 'csv') {
      return parsed.toString();
    }
    // Standard share URL (/spreadsheets/d/<SHEET_ID>/edit...)
    const idMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!idMatch?.[1]) return null;
    const gid = parsed.searchParams.get('gid') || parsed.hash.match(/gid=(\d+)/)?.[1] || '0';
    return `https://docs.google.com/spreadsheets/d/${idMatch[1]}/export?format=csv&gid=${gid}`;
  } catch {
    return null;
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const sheetUrl = String(body.sheetUrl || '').trim();
    const replaceExisting = body.replaceExisting !== false;

    const csvUrl = toGoogleSheetCsvUrl(sheetUrl);
    if (!csvUrl) {
      return NextResponse.json(
        { error: 'Please paste a valid https://docs.google.com/spreadsheets/... URL (shared as "Anyone with the link can view" or Published to Web as CSV).' },
        { status: 400 }
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(csvUrl, {
      signal: controller.signal,
      headers: { Accept: 'text/csv' },
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json(
        { error: `Could not read Google Sheet (HTTP ${res.status}). Make sure sharing is set to "Anyone with the link → Viewer".` },
        { status: 400 }
      );
    }

    const csvText = await res.text();
    if (csvText.trim().startsWith('<!DOCTYPE') || csvText.trim().startsWith('<html')) {
      return NextResponse.json(
        { error: 'Google Sheet is private. Set Share → "Anyone with the link → Viewer" (or File → Share → Publish to web → CSV).' },
        { status: 400 }
      );
    }

    const rows = parseCsv(csvText);
    if (rows.length < 2) {
      return NextResponse.json(
        { error: 'Sheet is empty or missing data rows. Expected header: kind,title,input_text,output_text' },
        { status: 400 }
      );
    }

    const headers = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, '_'));
    const kindIdx = headers.indexOf('kind');
    const titleIdx = headers.indexOf('title');
    const inputIdx = headers.indexOf('input_text') !== -1 ? headers.indexOf('input_text') : headers.indexOf('input');
    const outputIdx = headers.indexOf('output_text') !== -1 ? headers.indexOf('output_text') : headers.indexOf('output');

    if (kindIdx === -1 || inputIdx === -1 || outputIdx === -1) {
      return NextResponse.json(
        { error: 'Missing required columns. Sheet row 1 must have: kind, title, input_text, output_text' },
        { status: 400 }
      );
    }

    const parsedItems = rows
      .slice(1)
      .map((cols, idx) => ({
        kind: (cols[kindIdx] || '').toLowerCase().trim(),
        title: titleIdx >= 0 ? (cols[titleIdx] || '').trim() : '',
        input_text: (cols[inputIdx] || '').trim(),
        output_text: (cols[outputIdx] || '').trim(),
        active: true,
        sort_order: idx + 1,
      }))
      .filter((it) => VALID_KINDS.has(it.kind) && (it.input_text || it.output_text));

    if (parsedItems.length === 0) {
      return NextResponse.json(
        { error: 'No valid rows found. Allowed "kind" values: synonym, instruction, qa, test_case' },
        { status: 400 }
      );
    }

    if (replaceExisting) {
      await supabaseAdmin
        .from('assistant_training')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
    }

    const { data, error } = await supabaseAdmin
      .from('assistant_training')
      .insert(parsedItems)
      .select('*');

    if (error) throw error;
    try { revalidateTag('assistant-training', 'max'); } catch {}

    return NextResponse.json({
      imported: data?.length || 0,
      items: data || [],
    });
  } catch (err) {
    console.error('[Admin AI Assistant Sync Sheet]:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Google Sheet sync failed' },
      { status: 500 }
    );
  }
}

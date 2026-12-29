import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { STORE_SETTINGS_ID } from '@/lib/config/singleton-ids';
import { encryptSecretObject, decryptSecretObject } from '@/lib/utils/secret-crypto';

export const dynamic = 'force-dynamic';

type CredMap = Record<string, Record<string, string>>;

async function readCreds(): Promise<CredMap> {
  const { data } = await supabaseAdmin
    .from('store_settings')
    .select('ai_model_credentials')
    .eq('id', STORE_SETTINGS_ID)
    .maybeSingle();
  const raw = data?.ai_model_credentials;
  if (!raw) return {};
  if (typeof raw === 'string' && raw.startsWith('enc:v1:')) {
    const dec = decryptSecretObject<CredMap>(raw);
    return dec && typeof dec === 'object' ? dec : {};
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as CredMap) : {};
}

function maskKey(raw: string): string {
  const first = raw.split('\n').map((s) => s.trim()).filter(Boolean)[0] || '';
  if (!first) return '';
  if (first.length <= 8) return '••••••••';
  return `${first.slice(0, 4)}••••${first.slice(-4)}`;
}

/**
 * GET /api/admin/ai-assistant/key?provider=groq
 * Returns whether a dedicated API key is saved for the assistant (NEVER returns plaintext key).
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const provider = (req.nextUrl.searchParams.get('provider') || '').trim().toLowerCase();
  const creds = await readCreds();
  const assistantMap = creds.assistant || {};
  const sharedMap = creds.content || {};

  const dedicatedRaw = provider ? assistantMap[provider] || '' : '';
  const sharedRaw = provider ? sharedMap[provider] || '' : '';

  return NextResponse.json({
    provider,
    hasDedicatedKey: Boolean(dedicatedRaw.trim()),
    dedicatedMask: maskKey(dedicatedRaw),
    hasSharedKey: Boolean(sharedRaw.trim()),
    sharedMask: maskKey(sharedRaw),
  });
}

/**
 * POST /api/admin/ai-assistant/key
 * Body: { provider: string, apiKey: string } (empty apiKey clears dedicated key for that provider)
 * Encrypts and stores server-side in store_settings.ai_model_credentials.assistant[provider].
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const provider = String(body.provider || '').trim().toLowerCase();
    const apiKey = String(body.apiKey || '').trim();
    if (!provider) {
      return NextResponse.json({ error: 'Provider is required' }, { status: 400 });
    }

    const creds = await readCreds();
    const nextAssistant = { ...(creds.assistant || {}) };
    if (apiKey) {
      nextAssistant[provider] = apiKey;
    } else {
      delete nextAssistant[provider];
    }

    const nextCreds: CredMap = { ...creds, assistant: nextAssistant };
    const encrypted = encryptSecretObject(nextCreds);

    const { error } = await supabaseAdmin
      .from('store_settings')
      .update({ ai_model_credentials: encrypted, updated_at: new Date().toISOString() })
      .eq('id', STORE_SETTINGS_ID);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      hasDedicatedKey: Boolean(apiKey),
      dedicatedMask: maskKey(apiKey),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save API key' },
      { status: 500 }
    );
  }
}

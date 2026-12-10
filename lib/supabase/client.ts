import { createBrowserClient } from '@supabase/ssr';
import { SupabaseClient } from '@supabase/supabase-js';

const GLOBAL_KEY = '__SUPABASE_BROWSER_CLIENT__';

type SupabaseGlobal = typeof globalThis & {
  [GLOBAL_KEY]?: SupabaseClient;
};

export const createClient = (): SupabaseClient => {
  const g = (typeof window !== 'undefined' ? window : globalThis) as SupabaseGlobal;
  if (g[GLOBAL_KEY]) {
    return g[GLOBAL_KEY];
  }

  const rawSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const proxyUrl = (process.env.NEXT_PUBLIC_SUPABASE_PROXY_URL || '').trim();
  const supabaseUrl = (proxyUrl || rawSupabaseUrl).replace(/\/+$/, '');
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder';

  let cookieName: string | undefined;
  if (proxyUrl) {
    try {
      const ref = new URL(rawSupabaseUrl).hostname.split('.')[0];
      if (ref && ref !== 'placeholder') {
        cookieName = `sb-${ref}-auth-token`;
      }
    } catch {
      // ignore invalid URL
    }
  }

  const client = createBrowserClient(supabaseUrl, supabaseAnonKey, {
    isSingleton: true,
    ...(cookieName ? { cookieOptions: { name: cookieName } } : {}),
  });

  g[GLOBAL_KEY] = client;
  return client;
};

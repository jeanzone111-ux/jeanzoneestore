-- AI Shop Salesman Foundation (100% Additive, Opt-in Default OFF)
-- Rollback (if ever needed via "before ai assistant undo"):
--   DROP TABLE IF EXISTS public.assistant_messages;
--   DROP TABLE IF EXISTS public.assistant_sessions;
--   DROP TABLE IF EXISTS public.assistant_training;
--   ALTER TABLE public.store_settings DROP COLUMN IF EXISTS assistant_config;
--   (then recreate store_settings_public view & NOTIFY pgrst, 'reload schema')

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS assistant_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Recreate store_settings_public view excluding secret columns so assistant_config is readable on storefront
DO $$
DECLARE cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'store_settings'
    AND column_name NOT IN ('smtp_app_password','postex_api_token','content_keys','vision_keys','ai_model_credentials','resend_api_key');
  EXECUTE format('CREATE OR REPLACE VIEW public.store_settings_public AS SELECT %s FROM public.store_settings', cols);
END $$;
GRANT SELECT ON public.store_settings_public TO anon, authenticated, service_role;

-- Chat sessions (per visitor/conversation)
CREATE TABLE IF NOT EXISTS public.assistant_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'web',
  page_path TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  handoff_triggered BOOLEAN NOT NULL DEFAULT false,
  converted_order_id UUID,
  add_to_cart_count INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_sessions_visitor ON public.assistant_sessions(visitor_id);
CREATE INDEX IF NOT EXISTS idx_assistant_sessions_updated ON public.assistant_sessions(updated_at DESC);

-- Chat messages (history + feedback + wrong-answer review + usage stats)
CREATE TABLE IF NOT EXISTS public.assistant_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.assistant_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  tool_calls JSONB,
  products_shown JSONB,
  feedback TEXT CHECK (feedback IN ('up', 'down')),
  marked_wrong BOOLEAN NOT NULL DEFAULT false,
  wrong_note TEXT,
  provider TEXT,
  model TEXT,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_messages_session ON public.assistant_messages(session_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_assistant_messages_created ON public.assistant_messages(created_at DESC);

-- Self-training rules, approved Q&A, Roman Urdu synonyms, and publish test cases
CREATE TABLE IF NOT EXISTS public.assistant_training (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('instruction', 'qa', 'synonym', 'test_case')),
  title TEXT NOT NULL DEFAULT '',
  input_text TEXT NOT NULL DEFAULT '',
  output_text TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_training_kind ON public.assistant_training(kind, active, sort_order);

-- Strict RLS: service_role only (public storefront accesses via rate-limited server API routes)
ALTER TABLE public.assistant_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant_training ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.assistant_sessions FROM public, anon, authenticated;
REVOKE ALL ON TABLE public.assistant_messages FROM public, anon, authenticated;
REVOKE ALL ON TABLE public.assistant_training FROM public, anon, authenticated;

GRANT ALL ON TABLE public.assistant_sessions TO service_role;
GRANT ALL ON TABLE public.assistant_messages TO service_role;
GRANT ALL ON TABLE public.assistant_training TO service_role;

NOTIFY pgrst, 'reload schema';

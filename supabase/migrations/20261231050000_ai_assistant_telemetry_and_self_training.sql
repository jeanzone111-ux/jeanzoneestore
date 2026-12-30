-- Universal AI Shopping Assistant: Telemetry, Self-Training Proposals & Admin Audit Log
-- Additive & idempotent migration (safe for db:migrate:all across every store clone)
-- Rollback (if ever needed):
--   DROP TABLE IF EXISTS public.assistant_audit_logs;
--   DROP TABLE IF EXISTS public.assistant_improvement_proposals;
--   ALTER TABLE public.assistant_messages
--     DROP COLUMN IF EXISTS detected_intent,
--     DROP COLUMN IF EXISTS response_ms,
--     DROP COLUMN IF EXISTS zero_results,
--     DROP COLUMN IF EXISTS missing_size_chart_topic,
--     DROP COLUMN IF EXISTS masked_query;
--   NOTIFY pgrst, 'reload schema';

-- 1. Telemetry columns on assistant_messages (for Searches, Speed & Improve analytics)
ALTER TABLE public.assistant_messages
  ADD COLUMN IF NOT EXISTS detected_intent TEXT,
  ADD COLUMN IF NOT EXISTS response_ms INTEGER,
  ADD COLUMN IF NOT EXISTS zero_results BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS missing_size_chart_topic TEXT,
  ADD COLUMN IF NOT EXISTS masked_query TEXT;

CREATE INDEX IF NOT EXISTS idx_assistant_messages_intent
  ON public.assistant_messages (detected_intent, created_at DESC)
  WHERE detected_intent IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assistant_messages_zero_results
  ON public.assistant_messages (created_at DESC)
  WHERE zero_results = true;

-- 2. One-click Self-Training Proposals ("Improve from Searches")
-- Never auto-published without admin approval; never learns prices/stock/discounts from customers.
CREATE TABLE IF NOT EXISTS public.assistant_improvement_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('synonym', 'qa', 'instruction', 'test_case', 'needs_admin_answer', 'store_task')),
  title TEXT NOT NULL DEFAULT '',
  input_text TEXT NOT NULL DEFAULT '',
  output_text TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'search_logs',
  confidence NUMERIC(4, 2) NOT NULL DEFAULT 0.70,
  asked_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_proposals_status
  ON public.assistant_improvement_proposals (status, asked_count DESC, created_at DESC);

ALTER TABLE public.assistant_improvement_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access assistant_improvement_proposals" ON public.assistant_improvement_proposals;
CREATE POLICY "Admin full access assistant_improvement_proposals"
  ON public.assistant_improvement_proposals
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

REVOKE ALL ON public.assistant_improvement_proposals FROM public, anon;
GRANT ALL ON public.assistant_improvement_proposals TO authenticated, service_role;

-- 3. Admin Audit Log for AI Training, Imports, Approvals, Rollbacks & Settings
CREATE TABLE IF NOT EXISTS public.assistant_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_email TEXT,
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assistant_audit_logs_created
  ON public.assistant_audit_logs (created_at DESC);

ALTER TABLE public.assistant_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read assistant_audit_logs" ON public.assistant_audit_logs;
CREATE POLICY "Admin read assistant_audit_logs"
  ON public.assistant_audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

REVOKE ALL ON public.assistant_audit_logs FROM public, anon;
GRANT SELECT ON public.assistant_audit_logs TO authenticated;
GRANT ALL ON public.assistant_audit_logs TO service_role;

NOTIFY pgrst, 'reload schema';

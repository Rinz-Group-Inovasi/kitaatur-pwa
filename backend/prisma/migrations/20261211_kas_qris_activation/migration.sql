-- Add Kas QRIS activation flag on organizations and consent audit log table
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS kas_qris_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.org_kas_qris_consent_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  accepted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  accepted_role TEXT NOT NULL,
  terms_version TEXT NOT NULL,
  terms_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT NULL,
  user_agent TEXT NULL,
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_kas_qris_consent_org_time
  ON public.org_kas_qris_consent_logs (organization_id, accepted_at DESC);


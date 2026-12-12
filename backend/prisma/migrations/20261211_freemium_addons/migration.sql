-- Migration: Freemium + Pay-As-You-Go Add-ons & In-Bio Link
-- Idempotent SQL for Supabase PostgreSQL (public schema)

CREATE TABLE IF NOT EXISTS public.workspace_quotas (
  organization_id       UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  extra_member_slots    INTEGER NOT NULL DEFAULT 0 CHECK (extra_member_slots >= 0),
  extra_storage_bytes   BIGINT NOT NULL DEFAULT 0 CHECK (extra_storage_bytes >= 0),
  media_storage_bytes   BIGINT NOT NULL DEFAULT 0 CHECK (media_storage_bytes >= 0),
  data_storage_bytes    BIGINT NOT NULL DEFAULT 0 CHECK (data_storage_bytes >= 0),
  extra_fam_link_slots  INTEGER NOT NULL DEFAULT 0 CHECK (extra_fam_link_slots >= 0),
  in_bio_expires_at     TIMESTAMPTZ NULL,
  in_bio_grace_until    TIMESTAMPTZ NULL,
  is_unlimited_override BOOLEAN NOT NULL DEFAULT false,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.addon_transactions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  purchased_by           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addon_type             VARCHAR(40) NOT NULL CHECK (addon_type IN ('extra_member', 'extra_storage', 'extra_fam_link', 'in_bio_monthly')),
  quantity               INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price             NUMERIC(15, 2) NOT NULL CHECK (unit_price >= 0),
  original_amount        NUMERIC(15, 2) NOT NULL CHECK (original_amount >= 0),
  voucher_code           VARCHAR(50) NULL,
  discount_amount        NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  ppn_amount             NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0),
  payment_fee            NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (payment_fee >= 0),
  amount_paid            NUMERIC(15, 2) NOT NULL CHECK (amount_paid >= 0),
  status                 VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'expired', 'failed')),
  kitapay_transaction_id TEXT UNIQUE NULL,
  external_id            TEXT UNIQUE NOT NULL,
  payment_url            TEXT NULL,
  applied_at             TIMESTAMPTZ NULL,
  payment_expires_at     TIMESTAMPTZ NULL,
  entitlement_expires_at TIMESTAMPTZ NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_addon_tx_org_created
  ON public.addon_transactions (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_addon_tx_status_created
  ON public.addon_transactions (status, created_at);

CREATE INDEX IF NOT EXISTS idx_addon_tx_kitapay_unpaid
  ON public.addon_transactions (kitapay_transaction_id)
  WHERE status = 'unpaid';

CREATE TABLE IF NOT EXISTS public.workspace_files (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  uploaded_by      UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  module           VARCHAR(40) NOT NULL,
  entity_id        UUID NULL,
  storage_provider VARCHAR(30) NOT NULL DEFAULT 'cloudinary',
  storage_key      TEXT NOT NULL,
  file_url         TEXT NOT NULL,
  file_size_bytes  BIGINT NOT NULL CHECK (file_size_bytes >= 0),
  mime_type        VARCHAR(100) NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_workspace_files_org_created
  ON public.workspace_files (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_files_org_module_entity
  ON public.workspace_files (organization_id, module, entity_id);

CREATE TABLE IF NOT EXISTS public.workspace_in_bio (
  organization_id UUID PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  custom_slug     VARCHAR(80) UNIQUE NOT NULL,
  display_title   VARCHAR(150) NULL,
  bio_description TEXT NULL,
  links           JSONB NOT NULL DEFAULT '[]'::jsonb,
  theme_config    JSONB NULL,
  is_published    BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Seed feature flag for safe staged rollout (defaults to true; can be toggled to false for monitor-only mode)
INSERT INTO public.feature_flags (key, is_enabled, description)
VALUES (
  'enforce_workspace_quotas',
  true,
  'Aktifkan pembatasan kuota hard limit per workspace (30 member, 2 GB storage, 3 Fam Link)'
)
ON CONFLICT (key) DO NOTHING;


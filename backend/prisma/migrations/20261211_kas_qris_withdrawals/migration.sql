-- Migration: In-App Kas QRIS Payments & Bendahara KitaPay Withdrawals
-- 100% additive & idempotent SQL for Supabase PostgreSQL

CREATE TABLE IF NOT EXISTS public.dues_payments (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  initiated_by           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount                 NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
  payment_fee            NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (payment_fee >= 0),
  total_paid             NUMERIC(15, 2) NOT NULL CHECK (total_paid > 0),
  period_label           VARCHAR(100) NOT NULL DEFAULT 'Iuran Kas',
  description            TEXT NULL,
  status                 VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'paid', 'expired', 'failed')),
  kitapay_transaction_id TEXT UNIQUE NULL,
  external_id            TEXT UNIQUE NOT NULL,
  payment_url            TEXT NULL,
  financial_record_id    UUID NULL,
  paid_at                TIMESTAMPTZ NULL,
  payment_expires_at     TIMESTAMPTZ NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_dues_payments_org_created
  ON public.dues_payments (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dues_payments_org_status_paid
  ON public.dues_payments (organization_id, status, paid_at);

CREATE INDEX IF NOT EXISTS idx_dues_payments_kitapay_unpaid
  ON public.dues_payments (kitapay_transaction_id)
  WHERE status = 'unpaid';

CREATE TABLE IF NOT EXISTS public.org_withdrawals (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  requested_by       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount             NUMERIC(15, 2) NOT NULL CHECK (amount >= 10000),
  fee                NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
  net_amount         NUMERIC(15, 2) NOT NULL CHECK (net_amount > 0),
  bank_code          VARCHAR(30) NOT NULL CHECK (bank_code IN ('JAGO', 'DANA', 'GOPAY', 'SEABANK')),
  account_number     VARCHAR(60) NOT NULL,
  account_name       VARCHAR(150) NOT NULL,
  payout_type        VARCHAR(30) NOT NULL DEFAULT 'INSTANT_PAID',
  status             VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'FAILED')),
  kitapay_request_id TEXT UNIQUE NULL,
  proof_url          TEXT NULL,
  notes              TEXT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_org_withdrawals_org_created
  ON public.org_withdrawals (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_org_withdrawals_org_status
  ON public.org_withdrawals (organization_id, status);

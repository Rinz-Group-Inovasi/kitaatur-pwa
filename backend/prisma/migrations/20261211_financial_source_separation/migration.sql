-- Separate QRIS-originated financial records from manually entered records
ALTER TABLE public.financial_records
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';

UPDATE public.financial_records fr
SET source = 'qris'
FROM public.dues_payments dp
WHERE dp.financial_record_id = fr.id
  AND fr.source <> 'qris';

CREATE INDEX IF NOT EXISTS idx_financial_records_org_source
  ON public.financial_records (organization_id, source);


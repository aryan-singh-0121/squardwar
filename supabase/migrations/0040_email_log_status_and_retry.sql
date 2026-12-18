-- Migration 0040: Allow retry-safe payment webhook lifecycle states on email_payment_logs

ALTER TABLE public.email_payment_logs
  DROP CONSTRAINT IF EXISTS email_payment_logs_match_status_check;

ALTER TABLE public.email_payment_logs
  ADD CONSTRAINT email_payment_logs_match_status_check
  CHECK (match_status IN ('processing', 'matched', 'unmatched', 'manual_review', 'failed', 'duplicate'));

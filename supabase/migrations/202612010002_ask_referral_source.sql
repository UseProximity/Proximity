-- Per-landlord switch for the "list Proximity as your referral source" popup
-- the Apply button shows before opening a landlord's application (Wyatt,
-- 2026-12-01). On for every landlord to start; admins turn it off per landlord
-- on their admin record. Some landlords (Lux Living) can only credit a lease to
-- us through their application's lead-source field.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS ask_referral_source boolean NOT NULL DEFAULT true;

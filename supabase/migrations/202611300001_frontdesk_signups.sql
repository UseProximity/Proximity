-- Front Desk sign-ups from /frontdesk: the landlord waitlist and the tenant text
-- sign-up. Written by the server only (service role). RLS is on with no
-- policies, so the public key cannot read or write it.
-- Idempotent and not destructive: it only creates a new table and index.

create table if not exists public.frontdesk_signups (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('waitlist', 'tenant')),
  email text,
  name text,
  units text,
  plan text,
  phone text,
  -- True only when the tenant ticked the optional, unchecked-by-default box.
  sms_consent boolean not null default false,
  -- The exact sentence shown next to the box when they ticked it.
  consent_text text,
  consent_at timestamptz,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists frontdesk_signups_created_at_idx
  on public.frontdesk_signups (created_at desc);

alter table public.frontdesk_signups enable row level security;

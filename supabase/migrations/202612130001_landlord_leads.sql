-- Landlord leads from the public /landlords page (the "get my listing built" form).
-- Written by the server only (service role, POST /api/landlords/lead). RLS is on
-- with no policies, so the public key can neither read nor write it.
-- Each row also snapshots the visitor's marketing source (from the prx_msid
-- session cookie) so landlord leads can be counted by channel.
-- Idempotent and not destructive: it only creates a new table and an index.

create table if not exists public.landlord_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  phone text,
  property_address text not null,
  -- The landlord's own website, Zillow, AppFolio or other listing page, if given.
  listing_url text,
  -- '1', '2-4', '5-24', '25+' (a bucket, as picked on the form).
  units text,
  role text check (role is null or role in ('owner', 'manager', 'agent', 'other')),
  message text,
  -- Where on the site the form was sent from (e.g. /landlords, /listings/<id>).
  page_path text,
  marketing_session_id uuid references public.marketing_sessions(id) on delete set null,
  source text,
  medium text,
  campaign text,
  user_agent text,
  -- Team workflow: new -> contacted -> listing_built -> live, or lost.
  status text not null default 'new'
    check (status in ('new', 'contacted', 'listing_built', 'live', 'lost')),
  created_at timestamptz not null default now(),
  constraint landlord_leads_contact_present check (email is not null or phone is not null),
  constraint landlord_leads_lengths check (
    char_length(name) <= 120
    and char_length(property_address) <= 300
    and (email is null or char_length(email) <= 200)
    and (phone is null or char_length(phone) <= 30)
    and (listing_url is null or char_length(listing_url) <= 500)
    and (message is null or char_length(message) <= 2000)
    and (page_path is null or char_length(page_path) <= 500)
  )
);

create index if not exists landlord_leads_created_at_idx
  on public.landlord_leads (created_at desc);

alter table public.landlord_leads enable row level security;

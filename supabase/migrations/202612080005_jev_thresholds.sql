-- Jev thresholds a person set from the admin Agents page (Jev accuracy),
-- one row per change: the newest row per kind and model is in force, and an
-- Undo adds a row putting the previous value back (Wyatt, 2026-12-08). Until
-- a kind has a row the scoring uses Jev's answer as is. Server only.
-- Apply to dev and prod.
create table if not exists public.jev_thresholds (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('rent', 'date', 'terms', 'withdrawal', 'basis', 'specs', 'new_unit')),
  model text not null,
  threshold numeric check (threshold is null or (threshold >= 0.05 and threshold <= 0.99)),
  previous numeric,
  set_by uuid references public.users(id) on delete set null,
  set_at timestamptz not null default now(),
  note text,
  undoes uuid references public.jev_thresholds(id) on delete set null
);
create index if not exists idx_jev_thresholds_latest on public.jev_thresholds (model, kind, set_at desc);

alter table public.jev_thresholds enable row level security;
revoke all on public.jev_thresholds from anon, authenticated;
grant all on public.jev_thresholds to service_role;

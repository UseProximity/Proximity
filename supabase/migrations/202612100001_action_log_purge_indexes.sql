-- APPLY ORDER: do not apply to prod until the two-step scrub in
-- api/cron/purge-accounts (same PR) is on main. With these indexes and the old
-- route, the purge completes and its own scrub of the users row leaves the real
-- name, email and phone in action_log, on an account the job never selects
-- again. Without them the old route only times out, which is safe.
-- Dev: applied 2026-12-10. Prod: applied 2026-12-13, after #527 put the code on main.
--
-- Indexes for the account purge's audit-log redaction (api/cron/purge-accounts).
--
-- redactActionLog matches action_log rows by a key inside the old_data and
-- new_data snapshots (user_id, reviewer_email). With no index that is a
-- sequential scan that reads every snapshot, about 7 seconds on a 220 MB table,
-- and the update behind it ran past the 8 second API statement timeout. The
-- first account to reach its 30 day purge (2026-12-10) failed on that step, so
-- it was never tombstoned and would have failed again every night.
--
-- Partial indexes: only rows whose snapshot has the key are indexed (a few
-- thousand of ~130k), so they stay small and cost almost nothing on insert.
-- The purge's `col->>'key' = value` filter implies the IS NOT NULL predicate,
-- so the planner uses them as is.
--
-- CONCURRENTLY so the build never blocks the audit trigger's inserts, which
-- sit behind every audited write on the site. It cannot run inside a
-- transaction: apply each statement on its own.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_action_log_old_data_user_id
  ON public.action_log ((old_data->>'user_id'))
  WHERE (old_data->>'user_id') IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_action_log_new_data_user_id
  ON public.action_log ((new_data->>'user_id'))
  WHERE (new_data->>'user_id') IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_action_log_old_data_reviewer_email
  ON public.action_log ((old_data->>'reviewer_email'))
  WHERE (old_data->>'reviewer_email') IS NOT NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_action_log_new_data_reviewer_email
  ON public.action_log ((new_data->>'reviewer_email'))
  WHERE (new_data->>'reviewer_email') IS NOT NULL;

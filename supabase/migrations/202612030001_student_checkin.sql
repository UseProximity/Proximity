-- Student check-in email (Ben, 2026-12-03).
--
-- A student who went quiet 14 to 60 days ago gets one short email from
-- info@useproximity.org asking where their housing search stands, pointing at
-- matchmaking and asking for feedback. Sent by the daily cron
-- /api/cron/student-checkin (lib/studentCheckin/).
--
-- student_checkin_sends: one row per person ever picked. A student is emailed
-- at most ONCE, ever: the unique indexes below make a second claim fail, so
-- even two overlapping runs cannot send twice. A row whose send failed
-- (status 'failed') does not block a later attempt, because that person never
-- got the email. status 'skipped' is a manual "never email this account" entry
-- (team and test accounts, duplicates, broken addresses).
--
-- student_checkin_runs: the job log, one row per run of the send job and of
-- the daily health check (/api/cron/student-checkin-health), which emails
-- info@ when something is wrong.
--
-- student_checkin_candidates(): the people who match the rules today, with
-- their last activity and the listings they messaged about. The cron applies
-- the remaining rules (unsubscribed, bounced or complained, recent email,
-- already sent) in code. student_checkin_emailed_since() is the recent-email
-- lookup.
--
-- Backfill: the first batch was sent by hand on 2026-12-03 and logged to
-- sent_emails with kind 'student_checkin'. Those people are copied in as sent,
-- so the cron never emails them again. Every row that left the building
-- counts, including ones SES later marked delayed, bounced or complained;
-- only sends that never went out ('failed', 'rejected', 'suppressed') are left
-- out. On dev this copies nothing.
--
-- Idempotent. Not destructive. Apply to dev, verify, then prod.

CREATE TABLE IF NOT EXISTS public.student_checkin_sends (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        REFERENCES public.users(id) ON DELETE SET NULL,
  email       text        NOT NULL,
  version     text        CHECK (version IN ('A', 'B')),
  subject     text,
  listings    text[]      NOT NULL DEFAULT '{}',
  status      text        NOT NULL DEFAULT 'claimed'
                          CHECK (status IN ('claimed', 'sent', 'failed', 'skipped')),
  detail      text,
  run_id      uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  sent_at     timestamptz
);

-- Once per person, ever: by account and by address.
CREATE UNIQUE INDEX IF NOT EXISTS student_checkin_sends_once_per_user
  ON public.student_checkin_sends (user_id)
  WHERE status <> 'failed' AND user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS student_checkin_sends_once_per_email
  ON public.student_checkin_sends (lower(email))
  WHERE status <> 'failed';
CREATE INDEX IF NOT EXISTS student_checkin_sends_created_at_idx
  ON public.student_checkin_sends (created_at);

CREATE TABLE IF NOT EXISTS public.student_checkin_runs (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text        NOT NULL CHECK (kind IN ('send', 'health')),
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok          boolean     NOT NULL DEFAULT false,
  dry_run     boolean     NOT NULL DEFAULT false,
  stats       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  error       text
);
CREATE INDEX IF NOT EXISTS student_checkin_runs_started_at_idx
  ON public.student_checkin_runs (kind, started_at);

ALTER TABLE public.student_checkin_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_checkin_runs  ENABLE ROW LEVEL SECURITY;
-- No policies: internal tables, read and written by the service role only.

-- Students whose last activity on the site falls between max_days and
-- min_days ago. Activity is the newest of: an event (page view, click,
-- matchmaking), a saved or clicked listing, joining a conversation, a tour
-- request, a matchmaking answer, or signing up. Excludes deleted, system,
-- review-sandbox and billing-only accounts. inquired_listings holds one entry
-- per listing the student messaged a landlord about: {title, address}. Only
-- landlord ('direct') threads count, not Proxy threads, which open before the
-- student types anything. The student must have sent a message in the last 90
-- days, and the listing must still exist, so "a few weeks ago" stays true.
CREATE OR REPLACE FUNCTION public.student_checkin_candidates(min_days int DEFAULT 14, max_days int DEFAULT 60)
RETURNS TABLE (
  user_id            uuid,
  name               text,
  email              text,
  graduation_year    int,
  graduation_month   int,
  email_notifications boolean,
  last_activity      timestamptz,
  inquired_listings  jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH s AS (
    SELECT u.id, u.name, u.email, u.created_at, u.graduation_year, u.graduation_month, u.email_notifications
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE r.name = 'student'
      AND u.deleted_at IS NULL
      AND COALESCE(u.is_system, false) = false
      AND COALESCE(u.review_sandbox, false) = false
      AND COALESCE(u.billing_only, false) = false
      AND u.email IS NOT NULL
  ), a AS (
    SELECT s.*,
      GREATEST(
        (SELECT max(e.created_at) FROM events e WHERE e.user_id = s.id),
        (SELECT max(i.created_at) FROM user_listing_interactions i WHERE i.user_id = s.id),
        (SELECT max(c.joined_at) FROM chat_participants c WHERE c.user_id = s.id),
        (SELECT max(t.created_at) FROM tour_requests t WHERE t.student_id = s.id),
        (SELECT max(m.updated_at) FROM matchmaking_preferences m WHERE m.user_id = s.id),
        s.created_at
      ) AS last_activity
    FROM s
  )
  SELECT a.id, a.name, a.email, a.graduation_year::int, a.graduation_month::int, a.email_notifications, a.last_activity,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('title', x.title, 'address', x.address) ORDER BY x.first_at)
      FROM (
        SELECT l.id, l.title, l.address, min(cm.created_at) AS first_at
        FROM chat_threads ct
        JOIN thread_types tt ON tt.id = ct.thread_type_id AND tt.name = 'direct'
        JOIN listings l ON l.id = ct.listing_id AND l.deleted_at IS NULL
        JOIN chat_messages cm ON cm.thread_id = ct.id
          AND cm.sender_id = a.id
          AND cm.deleted_at IS NULL
          AND cm.created_at > now() - interval '90 days'
        WHERE ct.interested_user_id = a.id AND ct.deleted_at IS NULL
        GROUP BY l.id, l.title, l.address
      ) x
    ), '[]'::jsonb) AS inquired_listings
  FROM a
  WHERE a.last_activity < now() - make_interval(days => min_days)
    AND a.last_activity > now() - make_interval(days => max_days);
$$;

REVOKE ALL ON FUNCTION public.student_checkin_candidates(int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_checkin_candidates(int, int) TO service_role;

-- Of the given addresses, the ones Proximity emailed since a given time.
-- Matches case-insensitively: sent_emails.to_email keeps the case it was sent
-- with, and the cron compares lower-cased addresses. Takes the list as an
-- array so the call is a POST body, not a long URL.
CREATE OR REPLACE FUNCTION public.student_checkin_emailed_since(emails text[], since timestamptz)
RETURNS TABLE (email text)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT lower(se.to_email)
  FROM sent_emails se
  WHERE se.created_at >= since
    AND se.status IN ('sent', 'delivered', 'delayed')
    AND lower(se.to_email) = ANY (emails);
$$;

REVOKE ALL ON FUNCTION public.student_checkin_emailed_since(text[], timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_checkin_emailed_since(text[], timestamptz) TO service_role;

-- The hand-sent batch of 2026-12-03 (see the header).
INSERT INTO public.student_checkin_sends (user_id, email, subject, status, detail, created_at, sent_at)
SELECT DISTINCT ON (lower(se.to_email))
  se.user_id, lower(se.to_email), se.subject, 'sent', 'first batch, sent by hand', se.created_at, se.created_at
FROM public.sent_emails se
WHERE se.kind = 'student_checkin'
  AND se.status NOT IN ('failed', 'rejected', 'suppressed')
  AND se.to_email IS NOT NULL
ORDER BY lower(se.to_email), se.created_at
ON CONFLICT DO NOTHING;

-- What a sync read can now say about a page (fix/scrape-sync, 2026-12-09).
--
-- listing_unit_pages.last_status
--   off_market  the page says the apartment is off the market (a Zillow page
--               of a let unit): the unit's leases are withdrawn
--   not_found   the page answered 404 or 410 once; a second time in a row
--               makes it gone, until then the unit is left as it is
--
-- listing_source_monitors.last_status
--   not_found   the listing's page answered 404 or 410 once (as above)
--   empty_read  the read found no units while the listing shows some, and a
--               deeper read the same day found none either: nothing applied
--
-- 'skipped' (a weekday read code cannot do) is already allowed on monitors.

alter table public.listing_unit_pages drop constraint if exists listing_unit_pages_last_status_check;
alter table public.listing_unit_pages add constraint listing_unit_pages_last_status_check
  check (last_status = any (array['ok', 'gone', 'failed', 'off_market', 'not_found']));

alter table public.listing_source_monitors drop constraint if exists listing_source_monitors_last_status_check;
alter table public.listing_source_monitors add constraint listing_source_monitors_last_status_check
  check (last_status = any (array['ok', 'unchanged', 'changed', 'fetch_failed', 'parse_failed', 'suppressed', 'skipped', 'gone', 'url_stale', 'not_found', 'empty_read']));

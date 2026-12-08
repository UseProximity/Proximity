-- A light copy of an uploaded listing video (Wyatt, 2026-12-03). The landlord's
-- browser compresses the upload into two files: video_url keeps the uploaded
-- resolution for the full-screen viewer, and video_loop_url is a small, silent
-- 720p copy for the tile that loops beside the cover photo, which loads without
-- the student asking. Null for links and for uploads made without a copy (a
-- browser that can't compress); the tile then plays video_url.
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS video_loop_url text;

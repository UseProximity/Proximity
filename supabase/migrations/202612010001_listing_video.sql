-- One video per listing (Wyatt, 2026-12-01). Either a file uploaded to our R2
-- bucket, or a YouTube, Vimeo or Matterport link, normalised on save by
-- lib/listings/listingVideo.js. Kept on the listing rather than in
-- listing_images so it can never become a cover photo or a browse card image:
-- every reader of listing_images assumes a picture.
ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS video_url text;

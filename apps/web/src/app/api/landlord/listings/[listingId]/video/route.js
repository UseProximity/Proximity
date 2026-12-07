import { NextResponse } from "next/server";
import { DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { auth } from "@/auth";
import supabase from "@/lib/supabase";
import { r2, getBucket, getPublicBaseUrl } from "@/lib/r2";
import { isPropertyOwner } from "@/lib/listings/ownership";
import { addressToFolderSlug, imageUrlInUse, imageUrlsInUse, isIssuedVideoUrl } from "@/lib/listings/imageRefs";
import { parseVideoLink, describeVideo, VIDEO_MAX_BYTES } from "@/lib/listings/listingVideo";

/*
 * The listing's one video (listings.video_url).
 *
 * PUT    { url, loopUrl? }  set or replace it: a YouTube, Vimeo or Matterport
 *                 link, or the public URL of a file just sent to R2 through
 *                 /api/upload's presigned POST with kind "video" (the
 *                 property's video/ subfolder, the only place a video file is
 *                 taken from). With a file, `loopUrl` is its light copy for the
 *                 silent tile (listings.video_loop_url), checked the same way.
 * DELETE          remove it, and its light copy.
 *
 * The property owner decides, like the cover photo: the video takes the tile
 * beside it. Staff may too.
 *
 * @auth user
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function gate(listingId) {
  const session = await auth();
  if (!session?.user?.id) return { res: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!UUID_RE.test(listingId ?? "")) {
    return { res: NextResponse.json({ error: "Invalid listing id." }, { status: 400 }) };
  }
  const { data: listing } = await supabase
    .from("listings")
    .select("id, address, video_url, video_loop_url")
    .eq("id", listingId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!listing) return { res: NextResponse.json({ error: "Listing not found." }, { status: 404 }) };
  const allowed = session.user.role === "super" || (await isPropertyOwner(session.user.id, listingId));
  if (!allowed) {
    return {
      res: NextResponse.json(
        { error: "Only the property owner can change this listing's video." },
        { status: 403 }
      ),
    };
  }
  return { listing };
}

// The R2 key behind one of our public URLs, or null when the URL isn't ours.
function keyFromUrl(url) {
  const base = getPublicBaseUrl(null);
  if (!base || !url) return null;
  const prefix = base.endsWith("/") ? base : `${base}/`;
  if (!url.startsWith(prefix)) return null;
  const encoded = url.slice(prefix.length);
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

/*
 * Take an uploaded video out of the bucket once nothing uses it.
 *
 * Only files in a video/ subfolder, and only when no photo, floor plan or
 * listing video points at the URL (imageUrlInUse, which keeps the file when it
 * can't tell). Without both, a URL naming someone's photo could be submitted
 * here, refused as "not a video", and the photo deleted with it.
 * Non-fatal: an orphaned object costs a little storage, nothing a student sees.
 */
async function removeStoredFile(url) {
  if (describeVideo(url)?.kind !== "file") return;
  const key = keyFromUrl(url);
  if (!key || !key.includes("/video/")) return;
  if (await imageUrlInUse(url)) return;
  try {
    await r2.send(new DeleteObjectCommand({ Bucket: getBucket(null), Key: key }));
  } catch (err) {
    console.error("[listing video] R2 delete failed (non-fatal):", err.message);
  }
}

async function save(listingId, url, loopUrl = null) {
  const { error } = await supabase
    .from("listings")
    .update({ video_url: url, video_loop_url: loopUrl })
    .eq("id", listingId);
  return error;
}

/*
 * Check an uploaded file before it is stored: issued for this property, not
 * already used by anything, and what actually landed is a video no bigger than
 * the limit. Returns an error message, or null when it is fine. A file that
 * landed but fails is taken out of the bucket.
 */
async function checkUpload(url, listing) {
  const issued = { publicBase: getPublicBaseUrl(null), folder: addressToFolderSlug(listing.address) };
  // Not a link we can embed, so it has to be an upload /api/upload issued for
  // this property. Anything else (a landlord's own site, a Google Drive share)
  // would send students off the page, which a listing video must not.
  if (!isIssuedVideoUrl(url, issued)) {
    return "Paste a YouTube, Vimeo or Matterport link, or upload the video file.";
  }
  // A file another listing (or a photo, or a floor plan) already uses is not a
  // fresh upload, so it is not this listing's to take.
  if (await imageUrlsInUse([url])) return "That isn't an upload for this listing.";
  // The browser said how big the file was when it asked to upload it. Check
  // what actually landed: a presigned URL does not limit the size.
  let head;
  try {
    head = await r2.send(new HeadObjectCommand({ Bucket: getBucket(null), Key: keyFromUrl(url) }));
  } catch {
    return "That upload didn't finish. Please try again.";
  }
  const tooBig = (head.ContentLength ?? 0) > VIDEO_MAX_BYTES;
  const notVideo = !String(head.ContentType ?? "").startsWith("video/");
  if (tooBig || notVideo) {
    await removeStoredFile(url);
    return tooBig ? "Videos can be up to 1 GB." : "That file isn't a video.";
  }
  return null;
}

export async function PUT(req, { params }) {
  const { listingId } = await params;
  const { listing, res } = await gate(listingId);
  if (res) return res;

  const body = await req.json().catch(() => null);
  const raw = typeof body?.url === "string" ? body.url.trim() : "";
  if (!raw) return NextResponse.json({ error: "Add a link or a video file." }, { status: 400 });

  const link = parseVideoLink(raw);
  // Saving the video it already has is a no-op, before any file checks: an
  // older upload from before the video/ subfolder keeps working.
  if ((link?.url ?? raw) === listing.video_url) return NextResponse.json({ videoUrl: listing.video_url });

  const rawLoop = typeof body?.loopUrl === "string" ? body.loopUrl.trim() : "";
  let url;
  let loopUrl = null;
  if (link) {
    url = link.url;
  } else {
    const issued = { publicBase: getPublicBaseUrl(null), folder: addressToFolderSlug(listing.address) };
    // The loop copy is only ever taken out of the bucket when it is one this
    // property was issued (removeStoredFile also keeps anything in use).
    const dropLoop = async () => {
      if (rawLoop && rawLoop !== raw && isIssuedVideoUrl(rawLoop, issued)) await removeStoredFile(rawLoop);
    };
    const problem = await checkUpload(raw, listing);
    if (problem) {
      await dropLoop();
      return NextResponse.json({ error: problem }, { status: 400 });
    }
    // The loop copy is optional: when it fails its checks, keep the video
    // without it (the tile then plays the full copy) rather than lose both.
    if (rawLoop && rawLoop !== raw) {
      const loopProblem = await checkUpload(rawLoop, listing);
      if (loopProblem) {
        console.warn("[listing video] loop copy refused, saving without it:", loopProblem);
        await dropLoop();
      } else {
        loopUrl = rawLoop;
      }
    }
    url = raw;
  }

  const error = await save(listingId, url, loopUrl);
  if (error) {
    console.error("[listing video] save failed:", error.message);
    return NextResponse.json({ error: "Couldn't save the video." }, { status: 500 });
  }
  if (listing.video_url) await removeStoredFile(listing.video_url);
  if (listing.video_loop_url) await removeStoredFile(listing.video_loop_url);
  return NextResponse.json({ videoUrl: url, videoLoopUrl: loopUrl });
}

export async function DELETE(req, { params }) {
  const { listingId } = await params;
  const { listing, res } = await gate(listingId);
  if (res) return res;
  if (!listing.video_url) return NextResponse.json({ videoUrl: null });

  const error = await save(listingId, null);
  if (error) {
    console.error("[listing video] remove failed:", error.message);
    return NextResponse.json({ error: "Couldn't remove the video." }, { status: 500 });
  }
  await removeStoredFile(listing.video_url);
  if (listing.video_loop_url) await removeStoredFile(listing.video_loop_url);
  return NextResponse.json({ videoUrl: null });
}

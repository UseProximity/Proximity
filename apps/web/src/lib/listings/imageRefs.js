/*
 * Guards between listing photo rows and the R2 objects behind them.
 *
 * A photo row stores a public URL, and deleting the row deletes the object that
 * URL names. So the URL a row may carry, and the object a delete may remove,
 * have to be pinned down: otherwise a user registers someone else's photo URL
 * as their own row, deletes "their" photo, and the other listing's picture is
 * gone from the bucket.
 */
import supabase from "@/lib/supabase";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/**
 * The bucket folder /api/upload files a property's uploads under:
 * "1173 Moorlands Dr, St. Louis, MO 63117" → "1173-moorlands". The first two
 * words of the street, lowercased, letters and digits only.
 */
export function addressToFolderSlug(address) {
  const street = (address || "").split(",")[0].trim();
  const tokens = street.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens
    .slice(0, 2)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean)
    .join("-");
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/*
 * The characters an uploaded file's name may keep (safeUploadName). The
 * address checks below accept only these after the uuid, so a hand-made URL
 * cannot carry "#", "?", "%2F.." or anything else that would point the key
 * somewhere other than the file we issued.
 */
const NAME = "[A-Za-z0-9._-]+";

/**
 * A file name safe to put in a bucket key and a public URL: letters, digits,
 * dots, dashes and underscores, everything else one dash.
 * "Apt #2 walkthrough.mov" → "Apt-2-walkthrough.mov". A name with nothing left
 * becomes "upload" with its extension. A "#" or "?" in a name used to cut the
 * public URL short in the browser, so the file never loaded.
 */
export function safeUploadName(name) {
  const raw = String(name || "upload");
  const dot = raw.lastIndexOf(".");
  const ext = dot > 0 ? raw.slice(dot + 1).replace(/[^A-Za-z0-9]/g, "").slice(0, 10) : "";
  const stem = (dot > 0 ? raw.slice(0, dot) : raw)
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return `${stem || "upload"}${ext ? `.${ext}` : ""}`;
}

function issuedRe({ publicBase, folder }, sub) {
  const base = publicBase.endsWith("/") ? publicBase.slice(0, -1) : publicBase;
  return new RegExp(`^${escapeRe(base)}/${escapeRe(folder)}/${sub}${UUID}-${NAME}$`, "i");
}

/**
 * Whether `url` has the shape /api/upload hands out for this property's photos
 * and floor plans: <public base>/<property folder>/<uuid>-<file name>, and
 * nothing else. A video's URL (in the video/ subfolder) never matches.
 */
export function isIssuedUploadUrl(url, { publicBase, folder }) {
  if (typeof url !== "string" || !publicBase || !folder) return false;
  return issuedRe({ publicBase, folder }, "").test(url);
}

/**
 * The same for a video: <public base>/<property folder>/video/<uuid>-<name>.
 * Videos live in their own subfolder so no photo route can ever take a video's
 * file, and the video route can never take a photo's.
 */
export function isIssuedVideoUrl(url, { publicBase, folder }) {
  if (typeof url !== "string" || !publicBase || !folder) return false;
  return issuedRe({ publicBase, folder }, "video/").test(url);
}

/**
 * Whether any photo row (other than `excludeImageId`), any unit's floor plan
 * or any listing's video still points at this URL. A URL in use is never
 * registered again, and its object is never deleted from under whatever uses
 * it.
 */
export async function imageUrlInUse(url, { excludeImageId = null } = {}) {
  let photos = supabase.from("listing_images").select("id", { count: "exact", head: true }).eq("url", url);
  if (excludeImageId) photos = photos.neq("id", excludeImageId);
  const results = await Promise.all([
    photos,
    supabase.from("listing_units").select("id", { count: "exact", head: true }).eq("floor_plan_image_url", url),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("video_url", url),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("video_loop_url", url),
  ]);
  // Fail safe: when we can't tell, treat it as in use (keep the object).
  if (results.some((r) => r.error)) return true;
  return results.some((r) => (r.count ?? 0) > 0);
}

/**
 * imageUrlInUse for a batch: whether ANY of `urls` is already a photo row, a
 * floor plan or a listing video. One query per table instead of three per URL.
 * Fails safe the same way (an error counts as in use).
 */
export async function imageUrlsInUse(urls) {
  const unique = [...new Set(urls)];
  if (unique.length === 0) return false;
  const results = await Promise.all([
    supabase.from("listing_images").select("id", { count: "exact", head: true }).in("url", unique),
    supabase.from("listing_units").select("id", { count: "exact", head: true }).in("floor_plan_image_url", unique),
    supabase.from("listings").select("id", { count: "exact", head: true }).in("video_url", unique),
    supabase.from("listings").select("id", { count: "exact", head: true }).in("video_loop_url", unique),
  ]);
  if (results.some((r) => r.error)) return true;
  return results.some((r) => (r.count ?? 0) > 0);
}

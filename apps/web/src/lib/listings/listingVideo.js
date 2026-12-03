/*
 * A listing's one video (listings.video_url): what kind it is and how to play
 * it. Pure, so the editor, the save route and the listing page all read a link
 * the same way.
 *
 * A video only ever plays inside our page (Wyatt, 2026-12-01). A link is only
 * accepted from a host whose player can be embedded, so a click never sends a
 * student off to a landlord's own site. Anything else is refused on save.
 *
 * Kinds:
 *   file        an upload in our R2 bucket, played by a <video> element
 *   youtube     YouTube video or Short
 *   vimeo       Vimeo video, public or unlisted (the h= hash)
 *   matterport  Matterport 3D tour. Cannot autoplay, so its tile shows the
 *               tour's own start screen
 */

// The largest file a landlord can pick, and the largest we store. The browser
// compresses an upload first (lib/listings/compressVideo.js), so what lands is
// usually much smaller.
export const VIDEO_MAX_BYTES = 1024 * 1024 * 1024;
// A browser that can't compress uploads the file as it is, so it is held to
// the old, lighter limit.
export const VIDEO_UNCOMPRESSED_MAX_BYTES = 250 * 1024 * 1024;
export const VIDEO_FILE_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{5,12}$/;
const VIMEO_HASH = /^[0-9a-f]{6,20}$/i;
const MATTERPORT_ID = /^[A-Za-z0-9]{8,20}$/;

function toUrl(raw) {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > 2000) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

const hostOf = (u) => u.hostname.toLowerCase().replace(/^(www|m)\./, "");

/**
 * Read a pasted link. Returns { kind, id, hash?, url } with `url` the canonical
 * form we store, or null when it is not a link we can embed.
 */
export function parseVideoLink(raw) {
  const u = toUrl(raw);
  if (!u) return null;
  const host = hostOf(u);
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be") {
    let id = null;
    if (host === "youtu.be") id = parts[0];
    else if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(parts[0])) id = parts[1];
    if (!id || !YT_ID.test(id)) return null;
    return { kind: "youtube", id, url: `https://www.youtube.com/watch?v=${id}` };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    // vimeo.com/123, vimeo.com/123/abcdef (unlisted), player.vimeo.com/video/123?h=abcdef
    const at = parts[0] === "video" ? 1 : parts.findIndex((p) => VIMEO_ID.test(p));
    const id = at >= 0 ? parts[at] : null;
    if (!id || !VIMEO_ID.test(id)) return null;
    const hash = u.searchParams.get("h") || parts[at + 1] || null;
    const h = hash && VIMEO_HASH.test(hash) ? hash : null;
    return { kind: "vimeo", id, hash: h, url: `https://vimeo.com/${id}${h ? `/${h}` : ""}` };
  }

  if (host === "my.matterport.com" || host === "matterport.com") {
    const id = u.searchParams.get("m");
    if (!id || !MATTERPORT_ID.test(id)) return null;
    return { kind: "matterport", id, url: `https://my.matterport.com/show/?m=${id}` };
  }

  return null;
}

/**
 * What a stored video_url is. An uploaded file is anything that is not one of
 * the embeddable links; the save route only stores files it issued. `loopUrl`
 * (listings.video_loop_url) is an upload's light copy for the silent tile;
 * without one the tile plays `url`.
 */
export function describeVideo(url, loopUrl = null) {
  if (!url) return null;
  const link = parseVideoLink(url);
  if (link) return link;
  return { kind: "file", url, loopUrl: loopUrl || null };
}

/**
 * Where an embedded player points. `mode` "tile" is the silent loop beside the
 * cover photo; "full" is the viewer opened by a click, with sound and controls.
 * Returns null for a file (played by a <video> element instead).
 */
export function embedSrc(video, mode) {
  if (!video) return null;
  const tile = mode === "tile";
  if (video.kind === "youtube") {
    const q = tile
      ? `autoplay=1&mute=1&loop=1&playlist=${video.id}&controls=0&playsinline=1&rel=0&modestbranding=1&disablekb=1&iv_load_policy=3`
      : "autoplay=1&playsinline=1&rel=0&modestbranding=1";
    return `https://www.youtube-nocookie.com/embed/${video.id}?${q}`;
  }
  if (video.kind === "vimeo") {
    // background=1 is Vimeo's muted, looping, control-free mode.
    const q = [video.hash ? `h=${video.hash}` : null, tile ? "background=1" : "autoplay=1", "dnt=1"]
      .filter(Boolean)
      .join("&");
    return `https://player.vimeo.com/video/${video.id}?${q}`;
  }
  if (video.kind === "matterport") {
    // play=1 starts the tour straight away; the tile leaves it on its start screen.
    return `https://my.matterport.com/show/?m=${video.id}${tile ? "" : "&play=1"}`;
  }
  return null;
}

/** A still for places that show the video as a small picture (the editor). */
export function videoThumbnail(video) {
  if (video?.kind === "youtube") return `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`;
  return null;
}

export const VIDEO_KIND_LABEL = {
  file: "Uploaded video",
  youtube: "YouTube",
  vimeo: "Vimeo",
  matterport: "Matterport tour",
};

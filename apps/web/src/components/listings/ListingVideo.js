"use client";

/*
 * A listing's video on the student side (Wyatt, 2026-12-01).
 *
 * VideoTile   the silent loop: the tile beside the cover photo, and the
 *             video's square in the gallery. A click on it never reaches the
 *             player underneath (an invisible layer takes it), so it always
 *             opens our full-screen viewer rather than the host's site.
 * VideoPlayer the full-screen viewer, with sound and controls.
 *
 * Every video plays inside the page. Branding or links inside an embedded
 * player are the host's and are accepted.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Play, Box } from "lucide-react";
import { embedSrc, videoThumbnail } from "@/lib/listings/listingVideo";

function useMedia(query, fallback) {
  return useSyncExternalStore(
    (onChange) => {
      const q = window.matchMedia(query);
      q.addEventListener("change", onChange);
      return () => q.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => fallback
  );
}

// Visitors who ask their device for less motion get a still with a play button.
export function useReducedMotion() {
  return useMedia("(prefers-reduced-motion: reduce)", false);
}

// Whether the tile beside the cover is on screen at all (it is desktop only).
export function useDesktopTiles() {
  return useMedia("(min-width: 768px)", false);
}

function PlayBadge({ label }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white">
        <Play className="h-3.5 w-3.5 fill-white" /> {label}
      </span>
    </div>
  );
}

/*
 * An uploaded file, looping silently. Paused while it is off screen so it
 * costs nothing when scrolled past. A device that refuses to autoplay (an
 * iPhone in Low Power Mode) shows its first frame and a play badge instead.
 */
function FileLoop({ url, still }) {
  const ref = useRef(null);
  const [blocked, setBlocked] = useState(still);

  useEffect(() => {
    const el = ref.current;
    if (!el || still) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) el.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
        else el.pause();
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [still]);

  return (
    <>
      <video
        ref={ref}
        // #t gives Safari a first frame to show before (or instead of) playing.
        src={`${url}#t=0.1`}
        muted
        loop
        playsInline
        preload="metadata"
        className="absolute inset-0 h-full w-full object-cover"
      />
      {blocked && <PlayBadge label="Play" />}
    </>
  );
}

export function VideoTile({ video, onClick, className = "" }) {
  const reduced = useReducedMotion();
  const thumb = videoThumbnail(video);
  const isTour = video.kind === "matterport";

  let body;
  if (video.kind === "file") {
    body = <FileLoop url={video.url} still={reduced} />;
  } else if (reduced && !isTour) {
    body = thumb ? (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={thumb} alt="" className="absolute inset-0 h-full w-full object-cover" />
    ) : (
      <div className="absolute inset-0 bg-gray-900" />
    );
  } else {
    body = (
      <iframe
        src={embedSrc(video, "tile")}
        title={isTour ? "3D tour preview" : "Listing video"}
        allow="autoplay; encrypted-media; picture-in-picture"
        tabIndex={-1}
        loading="lazy"
        // Wider than the tile so the player's own letterboxing is cropped off.
        className="pointer-events-none absolute left-1/2 top-1/2 h-[140%] w-[140%] -translate-x-1/2 -translate-y-1/2 border-0"
      />
    );
  }

  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      {body}
      {(reduced || isTour) && video.kind !== "file" && <PlayBadge label={isTour ? "Explore" : "Play"} />}
      {/* Takes every click, so the player underneath never sees one. */}
      <button
        type="button"
        onClick={onClick}
        aria-label={isTour ? "Open the 3D tour" : "Play the listing video"}
        className="absolute inset-0 z-10 cursor-pointer"
      />
      {!isTour && (
        <span className="pointer-events-none absolute left-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
          <Play className="h-3 w-3 fill-white" /> Video
        </span>
      )}
      {isTour && (
        <span className="pointer-events-none absolute left-2 top-2 z-10 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
          <Box className="h-3 w-3" /> 3D tour
        </span>
      )}
    </div>
  );
}

// The full-screen viewer, with sound. Closing it unmounts it, which stops it.
export function VideoPlayer({ video }) {
  if (video.kind === "file") {
    return (
      <video
        src={video.url}
        controls
        autoPlay
        playsInline
        className="max-h-[90vh] max-w-[90vw] rounded-lg bg-black shadow-2xl"
      />
    );
  }
  return (
    <div className="aspect-video w-[90vw] max-w-6xl max-h-[85vh] overflow-hidden rounded-lg bg-black shadow-2xl">
      <iframe
        src={embedSrc(video, "full")}
        title={video.kind === "matterport" ? "3D tour" : "Listing video"}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture; xr-spatial-tracking"
        allowFullScreen
        className="h-full w-full border-0"
      />
    </div>
  );
}

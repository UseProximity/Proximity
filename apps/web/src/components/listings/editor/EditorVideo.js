"use client";

/*
 * The listing's one video, under its photos in the editor.
 *
 * Either a link (YouTube, Vimeo or a Matterport tour, the hosts whose players
 * can be embedded) or a file sent straight to R2 through a presigned URL, the
 * same route photos take, so a large file never passes through our server.
 * Students see it looping silently in the tile beside the cover photo, and
 * first in the gallery.
 *
 * Only the property owner sets it, like the cover. Anyone else sees it locked.
 */

import { useState } from "react";
import { Film, Link2, Lock, Trash2, Upload } from "lucide-react";
import toast from "react-hot-toast";
import {
  describeVideo,
  parseVideoLink,
  videoThumbnail,
  VIDEO_FILE_TYPES,
  VIDEO_KIND_LABEL,
  VIDEO_MAX_BYTES,
} from "@/lib/listings/listingVideo";

// Some browsers leave a .mov's type blank; go by the name then.
function fileType(file) {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" }[ext] ?? "";
}

// PUT to R2 with progress, which fetch can't report for an upload.
function putWithProgress(url, file, type, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Upload failed.")));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.send(file);
  });
}

function Preview({ video }) {
  const thumb = videoThumbnail(video);
  if (video.kind === "file") {
    return (
      <video
        src={video.url}
        muted
        playsInline
        preload="metadata"
        className="h-20 w-32 shrink-0 rounded-md bg-black object-cover ring-1 ring-gray-200"
      />
    );
  }
  return thumb ? (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img src={thumb} alt="" className="h-20 w-32 shrink-0 rounded-md object-cover ring-1 ring-gray-200" />
  ) : (
    <div className="flex h-20 w-32 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-400 ring-1 ring-gray-200">
      <Film className="h-6 w-6" />
    </div>
  );
}

export default function EditorVideo({ listing, isPropertyOwner, onChanged }) {
  const listingId = listing?._id || listing?.id;
  const video = describeVideo(listing?.videoUrl);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(null); // null | "link" | "remove" | number (upload progress 0..1)
  const inputId = `video-${listingId}`;

  const saveUrl = async (url) => {
    const res = await fetch(`/api/landlord/listings/${listingId}/video`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Couldn't save the video.");
    await onChanged?.();
  };

  const saveLink = async (e) => {
    e.preventDefault();
    if (!parseVideoLink(link)) {
      toast.error("Paste a YouTube, Vimeo or Matterport link.");
      return;
    }
    setBusy("link");
    try {
      await saveUrl(link);
      setLink("");
      toast.success("Video added.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (file) => {
    if (!file) return;
    const type = fileType(file);
    if (!VIDEO_FILE_TYPES.includes(type)) {
      toast.error("Upload an MP4, MOV or WebM video.");
      return;
    }
    if (file.size > VIDEO_MAX_BYTES) {
      toast.error("Videos can be up to 250 MB. Try a shorter clip, or paste a YouTube link.");
      return;
    }
    setBusy(0);
    try {
      const presignRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId, kind: "video", files: [{ name: file.name, type }] }),
      });
      const presignData = await presignRes.json().catch(() => ({}));
      if (!presignRes.ok) throw new Error(presignData.error || "Couldn't start the upload.");
      const { uploadUrl, publicUrl } = presignData.presigned[0];
      await putWithProgress(uploadUrl, file, type, (p) => setBusy(p));
      await saveUrl(publicUrl);
      toast.success("Video added.");
    } catch (err) {
      toast.error(err.message || "Upload failed.");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("remove");
    try {
      const res = await fetch(`/api/landlord/listings/${listingId}/video`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't remove the video.");
      await onChanged?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(null);
    }
  };

  const uploading = typeof busy === "number";

  return (
    <div className="border-t border-gray-100 px-4 py-3" data-gap="video">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Video</h4>
        <span className="text-xs text-gray-400">
          · Plays silently beside the cover photo, and first in the gallery
        </span>
      </div>

      {video ? (
        <div className="flex items-center gap-3">
          <Preview video={video} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-gray-800">{VIDEO_KIND_LABEL[video.kind]}</p>
            {video.kind !== "file" && (
              <p className="truncate text-xs text-gray-400">{video.url}</p>
            )}
            {video.kind === "matterport" && (
              <p className="text-xs text-gray-400">A 3D tour can&apos;t autoplay, so students see its start screen.</p>
            )}
          </div>
          {isPropertyOwner ? (
            <button
              type="button"
              onClick={remove}
              disabled={!!busy || busy === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 transition hover:border-red-300 hover:text-red-600 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {busy === "remove" ? "Removing…" : "Remove"}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-gray-400">
              <Lock className="h-3 w-3" /> Set by the property owner
            </span>
          )}
        </div>
      ) : !isPropertyOwner ? (
        <p className="text-xs text-gray-400">None yet. The property owner adds this.</p>
      ) : uploading ? (
        <div className="max-w-md">
          <p className="mb-1 text-xs text-gray-500">Uploading… {Math.round(busy * 100)}%</p>
          <progress
            value={busy}
            max={1}
            className="h-1.5 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-red-600 [&::-webkit-progress-bar]:bg-gray-100 [&::-webkit-progress-value]:bg-red-600"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={saveLink} className="flex min-w-0 flex-1 items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Link2 className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
              <input
                type="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="Paste a YouTube, Vimeo or Matterport link"
                className="w-full rounded-lg border border-gray-300 py-1.5 pl-8 pr-2 text-sm focus:border-red-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!link.trim() || busy === "link"}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
            >
              {busy === "link" ? "Saving…" : "Add"}
            </button>
          </form>
          <span className="text-xs text-gray-400 sm:px-1">or</span>
          <label
            htmlFor={inputId}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium text-gray-700 transition hover:border-red-300 hover:text-red-600"
          >
            <Upload className="h-3.5 w-3.5" /> Upload a file
          </label>
          <input
            id={inputId}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
            className="hidden"
            onChange={(e) => {
              upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}
      {isPropertyOwner && !video && !uploading && (
        <p className="mt-1.5 text-[11px] text-gray-400">MP4, MOV or WebM, up to 250 MB. MP4 plays in every browser.</p>
      )}
    </div>
  );
}

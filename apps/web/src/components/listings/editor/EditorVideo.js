"use client";

/*
 * The listing's one video, under its photos in the editor.
 *
 * Either a link (YouTube, Vimeo or a Matterport tour, the hosts whose players
 * can be embedded) or a file sent straight to R2 through a presigned URL, the
 * same route photos take, so a large file never passes through our server.
 * A file is compressed in the browser first (lib/listings/compressVideo.js):
 * a full-resolution copy for the viewer and a light 720p one for the tile.
 * Students see it looping silently in the tile beside the cover photo, and
 * first in the gallery.
 *
 * Only the property owner sets it, like the cover. Anyone else sees it locked.
 */

import { useEffect, useRef, useState } from "react";
import { Film, Link2, Lock, Trash2, Upload } from "lucide-react";
import toast from "react-hot-toast";
import {
  describeVideo,
  parseVideoLink,
  videoThumbnail,
  VIDEO_FILE_TYPES,
  VIDEO_KIND_LABEL,
  VIDEO_MAX_BYTES,
  VIDEO_UNCOMPRESSED_MAX_BYTES,
} from "@/lib/listings/listingVideo";

// Some browsers leave a .mov's type blank; go by the name then.
function fileType(file) {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" }[ext] ?? "";
}

// "tour.mov" -> "tour.mp4" / "tour-loop.mp4", for the compressed copies.
function mp4Name(name, suffix = "") {
  const base = name.replace(/\.[^.]+$/, "") || "video";
  return `${base}${suffix}.mp4`;
}

// PUT to R2 with progress, which fetch can't report for an upload. Stops when
// `signal` is aborted (the other file failed, or the landlord canceled).
function putWithProgress(url, file, type, onProgress, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Upload stopped."));
    const xhr = new XMLHttpRequest();
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.onabort = () => reject(new Error("Upload stopped."));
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
        src={video.loopUrl || video.url}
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
  const video = describeVideo(listing?.videoUrl, listing?.videoLoopUrl);
  const [link, setLink] = useState("");
  // null | "link" | "remove" | { phase: "compress" | "upload", p: 0..1 }
  const [busy, setBusy] = useState(null);
  // The running upload's controller: Cancel aborts it, at any step.
  const abortRef = useRef(null);
  const inputId = `video-${listingId}`;
  const working = busy && typeof busy === "object";

  // Leaving the page mid-compress or mid-upload loses the work, so ask first.
  useEffect(() => {
    if (!working) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  const saveUrl = async (url, loopUrl = null) => {
    const res = await fetch(`/api/landlord/listings/${listingId}/video`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(loopUrl ? { url, loopUrl } : { url }),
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
      toast.error("Videos can be up to 1 GB. Try a shorter clip, or paste a YouTube link.");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    // Once this upload has ended (done, failed or canceled), late progress
    // events from a still-running request never bring the bar back.
    let live = true;
    const show = (state) => live && setBusy(state);
    let cleanup = null;
    setBusy({ phase: "compress", p: 0 });
    try {
      // Loaded on demand: the compressor is only needed by a landlord uploading.
      const { compressVideo } = await import("@/lib/listings/compressVideo");
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      const out = await compressVideo(file, { onProgress: (p) => show({ phase: "compress", p }), signal });
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      cleanup = out?.cleanup ?? null;

      // This browser can't compress it: upload it as it is, under the lighter limit.
      if (!out && file.size > VIDEO_UNCOMPRESSED_MAX_BYTES) {
        throw new Error(
          "This browser can't shrink videos, so it can only upload up to 250 MB. Try Chrome or Safari, or a shorter clip."
        );
      }
      const parts = out
        ? [
            { blob: out.full, name: out.full === file ? file.name : mp4Name(file.name), type: out.full === file ? type : "video/mp4" },
            ...(out.loop ? [{ blob: out.loop, name: mp4Name(file.name, "-loop"), type: "video/mp4" }] : []),
          ]
        : [{ blob: file, name: file.name, type }];
      // Never send what the server would refuse after a long upload.
      if (parts.some((part) => part.blob.size > VIDEO_MAX_BYTES)) {
        throw new Error("This video is over 1 GB even after shrinking. Try a shorter clip, or paste a YouTube link.");
      }

      show({ phase: "upload", p: 0 });
      const presignRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId, kind: "video", files: parts.map(({ name, type }) => ({ name, type })) }),
      });
      const presignData = await presignRes.json().catch(() => ({}));
      if (!presignRes.ok) throw new Error(presignData.error || "Couldn't start the upload.");

      // One progress bar across both files, weighted by size. The first
      // failure stops the other upload.
      const total = parts.reduce((n, part) => n + part.blob.size, 0);
      const sent = parts.map(() => 0);
      await Promise.all(
        parts.map((part, i) =>
          putWithProgress(
            presignData.presigned[i].uploadUrl,
            part.blob,
            part.type,
            (p) => {
              sent[i] = p * part.blob.size;
              show({ phase: "upload", p: sent.reduce((a, b) => a + b, 0) / total });
            },
            signal
          ).catch((err) => {
            if (!signal.aborted) controller.abort();
            throw err;
          })
        )
      );
      await saveUrl(presignData.presigned[0].publicUrl, presignData.presigned[1]?.publicUrl ?? null);
      toast.success("Video added.");
    } catch (err) {
      if (err?.name === "ConversionCanceledError" || err?.name === "AbortError") toast("Upload canceled.");
      else toast.error(err.message || "Upload failed.");
    } finally {
      live = false;
      if (!signal.aborted) controller.abort();
      if (abortRef.current === controller) abortRef.current = null;
      await cleanup?.();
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
              disabled={!!busy}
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
      ) : working ? (
        <div className="max-w-md">
          <div className="mb-1 flex items-center justify-between gap-3">
            <p className="text-xs text-gray-500">
              {busy.phase === "compress"
                ? `Preparing your video so it loads fast… ${Math.round(busy.p * 100)}%`
                : `Uploading… ${Math.round(busy.p * 100)}%`}
            </p>
            {busy.phase === "compress" && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="text-xs font-medium text-gray-500 underline hover:text-red-600"
              >
                Cancel
              </button>
            )}
          </div>
          <progress
            value={busy.p}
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
      {isPropertyOwner && !video && !working && (
        <p className="mt-1.5 text-[11px] text-gray-400">
          MP4, MOV or WebM, up to 1 GB. We shrink it in your browser so it loads fast, at the same resolution.
        </p>
      )}
      {working && busy.phase === "compress" && (
        <p className="mt-1.5 text-[11px] text-gray-400">Keep this tab open until it finishes.</p>
      )}
    </div>
  );
}

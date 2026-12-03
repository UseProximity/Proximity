/*
 * Compress a listing video in the landlord's browser before it uploads
 * (Wyatt, 2026-12-03). Browser only: it uses the device's own video encoder
 * (WebCodecs, through mediabunny), so nothing passes through our servers.
 *
 * Two files come out of one upload:
 *   full  the uploaded resolution kept (4K stays 4K), re-encoded as H.264 MP4
 *         at a high quality, so it is never blurrier than what was uploaded.
 *         Played in the full-screen viewer, with sound.
 *   loop  a silent copy at most 720p tall (or wide, for a portrait clip) for
 *         the small tile that loops beside the cover photo. That tile loads
 *         without the student asking, so it gets the light file.
 *
 * H.264 MP4 plays in every browser, which an iPhone's HEVC .mov does not.
 * When the source already is an MP4 and re-encoding wouldn't make it at least
 * 10% smaller, the original is kept as the full copy. So is any original whose
 * re-encode would come out over the size limit (HEVC can grow as H.264).
 *
 * Output is written in pieces to the browser's private disk storage (OPFS)
 * rather than held in memory, so a file near 1 GB doesn't crash the tab. A
 * browser without it falls back to memory.
 *
 * Returns null when this browser can't compress the file at all; the caller
 * then uploads it as it is, under the uncompressed limit. Throws
 * ConversionCanceledError once `signal` is aborted, at any step.
 */

import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  canEncodeVideo,
} from "mediabunny";
import { VIDEO_MAX_BYTES } from "@/lib/listings/listingVideo";

const LOOP_SHORT_SIDE = 720;
// Share of the progress bar the full copy takes; the loop is small and silent.
const FULL_SHARE = 0.75;

export { ConversionCanceledError };

function even(n) {
  return Math.max(2, Math.round(n / 2) * 2);
}

/*
 * Where one output file is written. On disk (OPFS) when the browser allows
 * it: the finished file is a disk-backed File, never a copy in memory. The
 * index is reserved at the front ("reserve"), so it still starts playing
 * before it has fully downloaded. Otherwise in memory, as before.
 */
async function openTarget(tempFiles) {
  try {
    const dir = await navigator.storage?.getDirectory?.();
    if (dir) {
      const name = `listing-video-${crypto.randomUUID()}.mp4`;
      const handle = await dir.getFileHandle(name, { create: true });
      tempFiles.push(name);
      if (typeof handle.createWritable === "function") {
        const writable = await handle.createWritable();
        return {
          target: new StreamTarget(writable, { chunked: true }),
          fastStart: "reserve",
          finish: async () => {
            const f = await handle.getFile();
            return new File([f], "video.mp4", { type: "video/mp4" });
          },
        };
      }
    }
  } catch {
    // No usable disk storage (private browsing, older Safari): use memory.
  }
  const target = new BufferTarget();
  return {
    target,
    fastStart: "in-memory",
    finish: async () => new Blob([target.buffer], { type: "video/mp4" }),
  };
}

// Delete the temporary files once they have uploaded (or failed to).
async function removeTempFiles(names) {
  try {
    const dir = await navigator.storage?.getDirectory?.();
    if (!dir) return;
    await Promise.all(names.map((n) => dir.removeEntry(n).catch(() => {})));
  } catch {
    // Nothing to clean, or no access: the browser clears OPFS with site data.
  }
}

async function convert(file, { video, audio }, onProgress, ctx) {
  ctx.check();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const { target, fastStart, finish } = await openTarget(ctx.tempFiles);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart }), target });
  try {
    const conversion = await Conversion.init({ input, output, video, audio, tracks: "primary" });
    const videoKept = conversion.utilizedTracks.some((t) => t.type === "video");
    // Losing the sound in the full copy is not acceptable; fall back instead.
    const audioLost = conversion.discardedTracks.some(
      (d) => d.track.type === "audio" && d.reason !== "discarded_by_user"
    );
    if (!conversion.isValid || !videoKept || audioLost) return null;
    ctx.register(conversion);
    conversion.onProgress = (p) => onProgress(p);
    await conversion.execute();
    ctx.register(null);
    return await finish();
  } finally {
    input.dispose?.();
  }
}

/**
 * @param {File} file
 * @param {{ onProgress?: (p: number) => void, signal?: AbortSignal }} opts
 * @returns {Promise<{ full: Blob, loop: Blob | null, cleanup: () => Promise<void> } | null>}
 *   null when the browser can't compress it. Call `cleanup` once the upload is
 *   done (or failed) to delete the temporary files.
 */
export async function compressVideo(file, { onProgress = () => {}, signal } = {}) {
  const canceled = () => signal?.aborted === true;
  const tempFiles = [];
  let current = null;
  const onAbort = () => current?.cancel();
  signal?.addEventListener("abort", onAbort);
  const ctx = {
    tempFiles,
    check: () => {
      if (canceled()) throw new ConversionCanceledError();
    },
    register: (c) => {
      current = c;
      if (c && canceled()) c.cancel();
    },
  };
  // Every "can't compress" exit checks for a cancel first, so a cancel is
  // never mistaken for "upload the original instead".
  const giveUp = async () => {
    await removeTempFiles(tempFiles);
    ctx.check();
    return null;
  };

  try {
    ctx.check();
    if (typeof window === "undefined" || typeof window.VideoEncoder === "undefined") return await giveUp();

    let width;
    let height;
    let sourceCodec;
    let isMp4;
    try {
      const probe = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
      try {
        const track = await probe.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode())) return await giveUp();
        width = await track.getDisplayWidth();
        height = await track.getDisplayHeight();
        sourceCodec = await track.getCodec();
        isMp4 = (await probe.getFormat())?.mimeType === "video/mp4";
      } finally {
        probe.dispose?.();
      }
    } catch (err) {
      if (err instanceof ConversionCanceledError) throw err;
      return await giveUp();
    }

    const fullQuality = new Quality("high");
    if (!(await canEncodeVideo("avc", { width: even(width), height: even(height), quality: fullQuality }))) {
      return await giveUp();
    }

    // 1. Full copy: same size, always re-encoded (a copy of the packets would
    //    not compress anything). The sound is copied when it already is AAC.
    let full = await convert(
      file,
      {
        video: { codec: "avc", quality: fullQuality, forceTranscode: true },
        audio: { codec: "aac" },
      },
      (p) => onProgress(p * FULL_SHARE),
      ctx
    );
    ctx.check();
    if (!full) return await giveUp();
    // Re-encoding an MP4 that is already lean can make it bigger; keep the original then.
    if (isMp4 && sourceCodec === "avc" && full.size > file.size * 0.9) full = file;
    // A re-encode over the limit (HEVC can grow as H.264): keep the original,
    // which the editor has already held to the limit.
    if (full.size > VIDEO_MAX_BYTES) full = file;

    // 2. Loop copy: no sound (the tile is muted), at most 720p.
    const portrait = height > width;
    const shortSide = Math.min(width, height);
    const scale = shortSide > LOOP_SHORT_SIDE ? LOOP_SHORT_SIDE / shortSide : 1;
    const size = portrait ? { width: even(width * scale) } : { height: even(height * scale) };
    let loop = null;
    try {
      loop = await convert(
        file,
        {
          video: { codec: "avc", quality: new Quality("medium"), forceTranscode: true, ...size },
          audio: { discard: true },
        },
        (p) => onProgress(FULL_SHARE + p * (1 - FULL_SHARE)),
        ctx
      );
    } catch (err) {
      if (err instanceof ConversionCanceledError || canceled()) throw new ConversionCanceledError();
      // No loop copy is fine: the tile then plays the full copy.
      loop = null;
    }
    ctx.check();
    // A loop no lighter than the full copy is not worth a second file.
    if (loop && loop.size >= full.size) loop = null;
    onProgress(1);
    return { full, loop, cleanup: () => removeTempFiles(tempFiles) };
  } catch (err) {
    await removeTempFiles(tempFiles);
    if (err instanceof ConversionCanceledError || canceled()) throw new ConversionCanceledError();
    console.warn("[listing video] compression failed, uploading as is:", err?.message);
    return null;
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

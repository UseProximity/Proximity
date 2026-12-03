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
 * 10% smaller, the original is kept as the full copy.
 *
 * Returns null when this browser can't compress the file at all; the caller
 * then uploads it as it is, under the uncompressed limit.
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
  canEncodeVideo,
} from "mediabunny";

const LOOP_SHORT_SIDE = 720;
// Share of the progress bar the full copy takes; the loop is small and silent.
const FULL_SHARE = 0.75;

export { ConversionCanceledError };

function even(n) {
  return Math.max(2, Math.round(n / 2) * 2);
}

async function convert(file, { video, audio }, onProgress, register) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const output = new Output({
    // Index at the front, so a browser can start playing before the whole file arrives.
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });
  try {
    const conversion = await Conversion.init({ input, output, video, audio, tracks: "primary" });
    const videoKept = conversion.utilizedTracks.some((t) => t.type === "video");
    // Losing the sound in the full copy is not acceptable; fall back instead.
    const audioLost = conversion.discardedTracks.some(
      (d) => d.track.type === "audio" && d.reason !== "discarded_by_user"
    );
    if (!conversion.isValid || !videoKept || audioLost) return null;
    register(conversion);
    conversion.onProgress = (p) => onProgress(p);
    await conversion.execute();
    return new Blob([output.target.buffer], { type: "video/mp4" });
  } finally {
    input.dispose?.();
  }
}

/**
 * @param {File} file
 * @param {{ onProgress?: (p: number) => void, onCancelReady?: (cancel: () => void) => void }} opts
 * @returns {Promise<{ full: Blob, loop: Blob | null } | null>}
 *   null when the browser can't compress it. Throws ConversionCanceledError on cancel.
 */
export async function compressVideo(file, { onProgress = () => {}, onCancelReady = () => {} } = {}) {
  if (typeof window === "undefined" || typeof window.VideoEncoder === "undefined") return null;

  let current = null;
  let canceled = false;
  onCancelReady(() => {
    canceled = true;
    current?.cancel();
  });
  const register = (c) => {
    current = c;
    if (canceled) c.cancel();
  };

  let width;
  let height;
  let sourceCodec;
  let isMp4;
  try {
    const probe = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await probe.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) {
      probe.dispose?.();
      return null;
    }
    width = await track.getDisplayWidth();
    height = await track.getDisplayHeight();
    sourceCodec = await track.getCodec();
    const format = await probe.getFormat();
    isMp4 = format?.mimeType === "video/mp4";
    probe.dispose?.();
  } catch {
    return null;
  }

  const fullQuality = new Quality("high");
  if (!(await canEncodeVideo("avc", { width: even(width), height: even(height), quality: fullQuality }))) {
    return null;
  }

  try {
    // 1. Full copy: same size, always re-encoded (a copy of the packets would
    //    not compress anything). The sound is copied when it already is AAC.
    let full = await convert(
      file,
      {
        video: { codec: "avc", quality: fullQuality, forceTranscode: true },
        audio: { codec: "aac" },
      },
      (p) => onProgress(p * FULL_SHARE),
      register
    );
    if (canceled) throw new ConversionCanceledError();
    if (!full) return null;
    // Re-encoding an MP4 that is already lean can make it bigger; keep the original then.
    const keepOriginal = isMp4 && sourceCodec === "avc" && full.size > file.size * 0.9;
    if (keepOriginal) full = file;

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
        register
      );
    } catch (err) {
      if (err instanceof ConversionCanceledError || canceled) throw new ConversionCanceledError();
      // No loop copy is fine: the tile then plays the full copy.
      loop = null;
    }
    if (canceled) throw new ConversionCanceledError();
    // A loop no lighter than the full copy is not worth a second file.
    if (loop && loop.size >= full.size) loop = null;
    onProgress(1);
    return { full, loop };
  } catch (err) {
    if (err instanceof ConversionCanceledError || canceled) throw new ConversionCanceledError();
    console.warn("[listing video] compression failed, uploading as is:", err?.message);
    return null;
  }
}

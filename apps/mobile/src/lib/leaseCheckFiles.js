// Lease Check files: pick, prepare and upload, following web's LeaseCheckClient
// (apps/web/src/components/lease-check/LeaseCheckClient.js).
//
// Sources: the camera, the photo library and Files (PDFs, the same picker chat uses in
// lib/chatPdf.js). Each picked file becomes { uri, name, type, size, width, height },
// with `size` measured from its real bytes.
//
// Web's rules: PDF, JPEG, PNG, WebP or HEIC, at most 25 files, 32 MB in total after
// compressing. An image under 1 MB is sent as it is; a larger one is re-encoded as a
// JPEG (long edge 1600px, quality 0.72) and kept only if smaller; HEIC is always
// converted, since the analysis can't take it. PDFs pass through untouched. HEIF is
// treated as HEIC here: it is what some iPhone photos are, and is converted the same way.
import * as ImagePicker from "expo-image-picker";
import { File, Paths } from "expo-file-system";
import apiClient from "./apiClient";
import { encodeJpeg, readBlob } from "./chatPhotos";
import { userFacingError } from "./apiError";
import { ERROR_MESSAGES } from "./errorMessages";

export const LEASE_MAX_FILES = 25;
export const LEASE_MAX_TOTAL_BYTES = 32 * 1024 * 1024;
export const PDF_TYPE = "application/pdf";
const ALLOWED_TYPES = new Set([PDF_TYPE, "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MUST_CONVERT = new Set(["image/heic", "image/heif"]);
const COMPRESS_THRESHOLD_BYTES = 1 * 1024 * 1024;
const WEB_ENCODE = { maxDimension: 1600, quality: 0.72 };

const TYPES_BY_EXTENSION = {
  pdf: PDF_TYPE,
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  gif: "image/gif",
};

function typeOf(mimeType, name) {
  const type = (mimeType ?? "").toLowerCase();
  if (type === "image/jpg") return "image/jpeg";
  if (type) return type;
  const ext = (name ?? "").split(".").pop()?.toLowerCase();
  return TYPES_BY_EXTENSION[ext] ?? "";
}

// The server reads each file's type from the extension at the end of its name, and
// keeps at most the first 100 characters of that name. So every name sent ends in an
// extension for the file's real type (an existing one that fits is kept), within 100.
const MAX_NAME_LENGTH = 100;

function uploadName(name, type) {
  const match = /\.([^.]*)$/.exec(name);
  const ext =
    match && TYPES_BY_EXTENSION[match[1].toLowerCase()] === type
      ? match[1]
      : Object.keys(TYPES_BY_EXTENSION).find((key) => TYPES_BY_EXTENSION[key] === type);
  if (!ext) return name;
  const base = (match ? name.slice(0, match.index) : name) || "lease";
  return `${base.slice(0, MAX_NAME_LENGTH - ext.length - 1)}.${ext}`;
}

export function isAllowedType(type) {
  return ALLOWED_TYPES.has(type);
}

async function fromAsset(asset, index) {
  const type = typeOf(asset.mimeType, asset.fileName ?? asset.uri);
  const ext = Object.keys(TYPES_BY_EXTENSION).find((key) => TYPES_BY_EXTENSION[key] === type) ?? "jpg";
  return {
    uri: asset.uri,
    name: asset.fileName || `photo-${index + 1}.${ext}`,
    type,
    size: (await readBlob(asset.uri)).size,
    width: asset.width,
    height: asset.height,
  };
}

// Each picker resolves to { status: "denied" }, { status: "cancelled" } or
// { status: "ok", files }. `startIndex` numbers photos that come without a name.

export async function pickFromCamera({ startIndex = 0 } = {}) {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { status: "denied" };
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: "images", quality: 1 });
  if (result.canceled) return { status: "cancelled" };
  return { status: "ok", files: await Promise.all(result.assets.map((a, i) => fromAsset(a, startIndex + i))) };
}

// `limit` is the room left in the list (1 or more).
export async function pickFromLibrary({ startIndex = 0, limit = LEASE_MAX_FILES } = {}) {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { status: "denied" };
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: "images",
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  if (result.canceled) return { status: "cancelled" };
  return { status: "ok", files: await Promise.all(result.assets.map((a, i) => fromAsset(a, startIndex + i))) };
}

// Copied into the cache first, as chat does, so the file stays readable after the
// picker's temporary access ends (Android content:// URIs). The picker offers PDFs
// only, so each file is a PDF even when a provider reports a generic type.
export async function pickPdfs() {
  const picked = await File.pickFileAsync({ mimeTypes: [PDF_TYPE], multipleFiles: true });
  if (picked.canceled) return { status: "cancelled" };
  const files = await Promise.all(
    picked.result.map(async (original, i) => {
      let file = original;
      try {
        const copy = new File(Paths.cache, `lease-check-${Date.now()}-${i}.pdf`);
        await original.copy(copy);
        file = copy;
      } catch {
        // Use the picked file as it is.
      }
      return {
        uri: file.uri,
        name: original.name || `lease-${i + 1}.pdf`,
        type: PDF_TYPE,
        size: (await readBlob(file.uri)).size,
      };
    })
  );
  return { status: "ok", files };
}

// Web's compressImage(): the file to upload in place of `file` (PDFs as they are),
// named for what it really is.
export async function prepareLeaseFile(file) {
  const ready = await compress(file);
  return { ...ready, name: uploadName(ready.name, ready.type) };
}

async function compress(file) {
  if (file.type === PDF_TYPE) return file;
  const mustConvert = MUST_CONVERT.has(file.type);
  if (!mustConvert && file.size < COMPRESS_THRESHOLD_BYTES) return file;

  let encoded;
  try {
    encoded = await encodeJpeg(file, WEB_ENCODE);
  } catch {
    if (mustConvert) throw userFacingError(ERROR_MESSAGES.LEASE_CHECK.heic(file.name));
    return file;
  }
  if (!encoded.bytes || (!mustConvert && encoded.bytes >= file.size)) return file;
  return {
    uri: encoded.uri,
    name: file.name,
    type: "image/jpeg",
    size: encoded.bytes,
  };
}

// Straight to R2 through a presigned URL, which is locked to the size sent at presign.
export async function uploadLeaseFile(uploadUrl, file) {
  const blob = await readBlob(file.uri);
  await apiClient.uploads.uploadToPresignedUrl(uploadUrl, blob, file.type);
}

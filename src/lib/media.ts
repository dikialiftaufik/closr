import { createHash } from "node:crypto";
import sharp from "sharp";

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = ["application/pdf"] as const;
export const ALLOWED_AUDIO_MIME_TYPES = ["audio/ogg"] as const;

export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
export type AllowedAudioMimeType = (typeof ALLOWED_AUDIO_MIME_TYPES)[number];

export type MediaValidationResult =
  | { ok: true }
  | { ok: false; reason: string };

const MAX_DIMENSION_PX = 1600;
const JPEG_QUALITY = 82;
const DHASH_WIDTH = 9;
const DHASH_HEIGHT = 8;
const HEX_64BIT_PATTERN = /^[0-9a-fA-F]{16}$/;

export function normalizeMediaMimeType(mimeType: string): string {
  const base = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "image/jpg" || base === "image/pjpeg") {
    return "image/jpeg";
  }
  if (base === "audio/oga" || base === "audio/opus") {
    return "audio/ogg";
  }
  return base;
}

function validateFileSize(sizeBytes: number): MediaValidationResult | null {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, reason: "Ukuran file tidak valid atau kosong." };
  }
  if (sizeBytes > MAX_MEDIA_BYTES) {
    return { ok: false, reason: "Ukuran file melebihi batas maksimal 10 MB." };
  }
  return null;
}

/**
 * Validasi tipe MIME dan ukuran media yang masuk.
 * Secara bawaan hanya mengizinkan gambar JPG, PNG, dan WEBP maksimal 10 MB.
 */
export function validateMediaFile(
  mimeType: string,
  sizeBytes: number,
  options?: { allowAudio?: boolean; allowPdf?: boolean },
): MediaValidationResult {
  const sizeError = validateFileSize(sizeBytes);
  if (sizeError) return sizeError;

  const normalized = normalizeMediaMimeType(mimeType);
  if ((ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(normalized)) {
    return { ok: true };
  }

  if (
    options?.allowPdf &&
    (ALLOWED_DOCUMENT_MIME_TYPES as readonly string[]).includes(normalized)
  ) {
    return { ok: true };
  }

  if (
    options?.allowAudio &&
    (ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(normalized)
  ) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: options?.allowPdf
      ? "Format file tidak didukung. Gunakan JPG, JPEG, PNG, WEBP, atau PDF."
      : options?.allowAudio
        ? "Format file tidak didukung. Gunakan JPG, PNG, WEBP, atau audio OGG."
        : "Format gambar tidak didukung. Gunakan JPG, PNG, atau WEBP.",
  };
}

/**
 * Validasi khusus pesan suara (voice note) bertipe audio OGG maksimal 10 MB.
 */
export function validateVoiceNoteFile(
  mimeType: string,
  sizeBytes: number,
): MediaValidationResult {
  const sizeError = validateFileSize(sizeBytes);
  if (sizeError) return sizeError;

  const normalized = normalizeMediaMimeType(mimeType);
  if ((ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(normalized)) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: "Format audio tidak didukung. Gunakan audio OGG.",
  };
}

/**
 * Hitung hash SHA-256 hex huruf kecil dari buffer file.
 */
export function computeSha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Putar otomatis sesuai EXIF, kecilkan sisi terpanjang <= 1600px, lalu simpan JPEG q=82.
 */
export async function compressReceiptImage(buffer: Buffer): Promise<Buffer> {
  if (buffer.length === 0) {
    throw new Error("Buffer gambar kosong.");
  }

  return sharp(buffer)
    .rotate()
    .resize(MAX_DIMENSION_PX, MAX_DIMENSION_PX, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();
}

/**
 * Hitung perceptual hash 64-bit (dHash 9x8 grayscale) sebagai 16 karakter hex huruf kecil.
 */
export async function computeImagePhash(buffer: Buffer): Promise<string> {
  if (buffer.length === 0) {
    throw new Error("Buffer gambar kosong.");
  }

  const pixels = await sharp(buffer)
    .rotate()
    .grayscale()
    .resize(DHASH_WIDTH, DHASH_HEIGHT, { fit: "fill" })
    .raw()
    .toBuffer();

  const expectedLength = DHASH_WIDTH * DHASH_HEIGHT;
  if (pixels.length < expectedLength) {
    throw new Error(
      `Gagal menghitung pHash: jumlah piksel ${pixels.length}, seharusnya ${expectedLength}.`,
    );
  }

  let hash = 0n;
  for (let y = 0; y < DHASH_HEIGHT; y += 1) {
    const rowOffset = y * DHASH_WIDTH;
    for (let x = 0; x < DHASH_WIDTH - 1; x += 1) {
      const left = pixels[rowOffset + x] ?? 0;
      const right = pixels[rowOffset + x + 1] ?? 0;
      hash = (hash << 1n) | (left > right ? 1n : 0n);
    }
  }

  return hash.toString(16).padStart(16, "0");
}

/**
 * Hitung jarak Hamming bit-per-bit antara dua string pHash 16 karakter hex.
 */
export function hammingDistanceHex(a: string, b: string): number {
  if (!HEX_64BIT_PATTERN.test(a) || !HEX_64BIT_PATTERN.test(b)) {
    throw new Error("Hash perceptual harus berupa 16 karakter heksadesimal.");
  }

  let xor = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let distance = 0;
  while (xor > 0n) {
    distance += Number(xor & 1n);
    xor >>= 1n;
  }
  return distance;
}

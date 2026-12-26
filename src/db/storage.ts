import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerSupabaseEnv } from "@/lib/env";

export function buildReceiptStoragePath(
  orgId: string,
  receiptId: string,
  date: Date = new Date(),
): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${orgId}/${yyyy}-${mm}/${receiptId}.jpg`;
}

export async function uploadReceiptImage(
  supabase: SupabaseClient,
  orgId: string,
  receiptId: string,
  jpegBuffer: Buffer,
): Promise<string> {
  const { SUPABASE_STORAGE_BUCKET } = getServerSupabaseEnv();
  const path = buildReceiptStoragePath(orgId, receiptId);

  const { error } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .upload(path, jpegBuffer, {
      contentType: "image/jpeg",
      upsert: true,
    });

  if (error) {
    throw new Error(`Gagal mengunggah foto nota ke Storage: ${error.message}`);
  }

  return path;
}

export async function createReceiptSignedUrl(
  supabase: SupabaseClient,
  filePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  const { SUPABASE_STORAGE_BUCKET } = getServerSupabaseEnv();
  const { data, error } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .createSignedUrl(filePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(`Gagal membuat signed URL: ${error?.message ?? "tidak tersedia"}`);
  }

  return data.signedUrl;
}

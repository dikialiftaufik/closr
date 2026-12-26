import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerSupabaseEnv } from "@/lib/env";

export function buildReceiptStoragePath(
  orgId: string,
  receiptId: string,
  date: Date = new Date(),
  extension: "jpg" | "pdf" = "jpg",
): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${orgId}/${yyyy}-${mm}/${receiptId}.${extension}`;
}

export async function uploadReceiptFile(
  supabase: SupabaseClient,
  orgId: string,
  receiptId: string,
  buffer: Buffer,
  contentType: "image/jpeg" | "application/pdf",
): Promise<string> {
  const { SUPABASE_STORAGE_BUCKET } = getServerSupabaseEnv();
  const extension = contentType === "application/pdf" ? "pdf" : "jpg";
  const path = buildReceiptStoragePath(orgId, receiptId, new Date(), extension);

  const { error } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .upload(path, buffer, {
      contentType,
      upsert: true,
    });

  if (error) {
    throw new Error(`Gagal mengunggah file nota ke Storage: ${error.message}`);
  }

  return path;
}

export async function uploadReceiptImage(
  supabase: SupabaseClient,
  orgId: string,
  receiptId: string,
  jpegBuffer: Buffer,
): Promise<string> {
  return uploadReceiptFile(supabase, orgId, receiptId, jpegBuffer, "image/jpeg");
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

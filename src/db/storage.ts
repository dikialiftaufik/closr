import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerSupabaseEnv } from "@/lib/env";

export function buildReceiptStoragePath(
  orgId: string,
  receiptId: string,
  date: Date = new Date(),
  extension: "jpg" | "pdf" | "ogg" = "jpg",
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
  contentType: "image/jpeg" | "application/pdf" | "audio/ogg",
): Promise<string> {
  const { SUPABASE_STORAGE_BUCKET } = getServerSupabaseEnv();
  const extension =
    contentType === "application/pdf"
      ? "pdf"
      : contentType === "audio/ogg"
        ? "ogg"
        : "jpg";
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

export const XLSX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function buildTemplateStoragePath(
  orgId: string,
  templateId: string,
): string {
  return `${orgId}/templates/${templateId}.xlsx`;
}

export async function uploadTemplateFile(
  supabase: SupabaseClient,
  orgId: string,
  templateId: string,
  buffer: Buffer,
): Promise<string> {
  const { SUPABASE_STORAGE_BUCKET } = getServerSupabaseEnv();
  const path = buildTemplateStoragePath(orgId, templateId);

  const { error } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .upload(path, buffer, {
      contentType: XLSX_MIME_TYPE,
      upsert: true,
    });

  if (error) {
    throw new Error(`Gagal mengunggah template ke Storage: ${error.message}`);
  }

  return path;
}

export async function downloadTemplateFile(
  supabase: SupabaseClient,
  filePath: string,
): Promise<Buffer> {
  const { SUPABASE_STORAGE_BUCKET } = getServerSupabaseEnv();
  const { data, error } = await supabase.storage
    .from(SUPABASE_STORAGE_BUCKET)
    .download(filePath);

  if (error || !data) {
    throw new Error(
      `Gagal mengunduh file template dari Storage: ${error?.message ?? "tidak tersedia"}`,
    );
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

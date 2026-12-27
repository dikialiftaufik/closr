import { z } from "zod";

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.replace(/\s+#.*$/, "").trim();
}

const publicSupabaseEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url("NEXT_PUBLIC_SUPABASE_URL tidak valid"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .min(1, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY wajib diisi"),
});

const serverSupabaseEnvSchema = publicSupabaseEnvSchema.extend({
  SUPABASE_SECRET_KEY: z.string().min(1, "SUPABASE_SECRET_KEY wajib diisi"),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default("receipts"),
});

const telegramEnvSchema = z.object({
  TELEGRAM_BOT_TOKEN: z.string().min(1, "TELEGRAM_BOT_TOKEN wajib diisi"),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1).optional(),
});

const geminiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY wajib diisi"),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.8-flash"),
  GEMINI_FALLBACK_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
});

export function getPublicSupabaseEnv() {
  return publicSupabaseEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: cleanEnvValue(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
  });
}

export function getServerSupabaseEnv() {
  return serverSupabaseEnvSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: cleanEnvValue(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
    SUPABASE_SECRET_KEY: cleanEnvValue(process.env.SUPABASE_SECRET_KEY),
    SUPABASE_STORAGE_BUCKET:
      cleanEnvValue(process.env.SUPABASE_STORAGE_BUCKET) || "receipts",
  });
}

export function getTelegramEnv() {
  return telegramEnvSchema.parse({
    TELEGRAM_BOT_TOKEN: cleanEnvValue(process.env.TELEGRAM_BOT_TOKEN),
    TELEGRAM_WEBHOOK_SECRET: cleanEnvValue(process.env.TELEGRAM_WEBHOOK_SECRET),
  });
}

export function getGeminiEnv() {
  return geminiEnvSchema.parse({
    GEMINI_API_KEY: cleanEnvValue(process.env.GEMINI_API_KEY),
    GEMINI_MODEL: cleanEnvValue(process.env.GEMINI_MODEL) || "gemini-3.8-flash",
    GEMINI_FALLBACK_MODEL:
      cleanEnvValue(process.env.GEMINI_FALLBACK_MODEL) || "gemini-3.5-flash-lite",
  });
}

export function getDeepSeekEnv() {
  const apiKey = cleanEnvValue(process.env.DEEPSEEK_API_KEY);
  if (!apiKey) return null;
  return {
    DEEPSEEK_API_KEY: apiKey,
    DEEPSEEK_MODEL: cleanEnvValue(process.env.DEEPSEEK_MODEL) || "deepseek-flash",
    DEEPSEEK_BASE_URL:
      cleanEnvValue(process.env.DEEPSEEK_BASE_URL) || "https://api.deepseek.com",
  };
}

export function getMessagingChannel(): "whatsapp" | "telegram" {
  const raw = cleanEnvValue(process.env.MESSAGING_CHANNEL)?.toLowerCase();
  return raw === "whatsapp" ? "whatsapp" : "telegram";
}

import { createClient } from "@supabase/supabase-js";
import { getServerSupabaseEnv } from "@/lib/env";

/**
 * Klien Supabase dengan SUPABASE_SECRET_KEY (melewati RLS).
 * HANYA boleh digunakan di server (webhook/worker/skrip).
 * Setiap kueri WAJIB menyertakan filter `org_id` secara eksplisit.
 */
export function createAdminSupabaseClient() {
  const env = getServerSupabaseEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { MemberRole, MemberRow, OrganizationRow } from "@/db/types";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  member: MemberRow;
  organization: OrganizationRow;
}

/**
 * Mengambil konteks pengguna, keanggotaan, dan perusahaan aktif.
 * Selalu memverifikasi sesi lewat `auth.getUser()` (bukan `getSession()`).
 */
export async function getCurrentMember(): Promise<AuthenticatedContext | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data: member, error: memberError } = await supabase
    .from("members")
    .select("id, org_id, user_id, role, full_name, phone, created_at")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (memberError || !member) {
    return null;
  }

  const { data: organization, error: orgError } = await supabase
    .from("organizations")
    .select("id, name, settings, created_at")
    .eq("id", member.org_id)
    .single();

  if (orgError || !organization) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email ?? "",
    member: member as MemberRow,
    organization: organization as OrganizationRow,
  };
}

/**
 * Memastikan pengguna sudah login dan memiliki peran yang diizinkan.
 * Peran diperiksa di server dan database (RLS).
 */
export async function requireMember(
  allowedRoles?: MemberRole[],
): Promise<AuthenticatedContext> {
  const context = await getCurrentMember();

  if (!context) {
    redirect("/login");
  }

  if (allowedRoles && !allowedRoles.includes(context.member.role)) {
    throw new Error("Akses ditolak. Peran akun ini tidak memiliki izin untuk tindakan tersebut.");
  }

  return context;
}

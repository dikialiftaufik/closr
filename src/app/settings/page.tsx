import { SettingsManager } from "@/app/settings/settings-manager";
import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { CostCenterRow, OrganizationSettings } from "@/db/types";
import { DEFAULT_AUDIT_THRESHOLDS } from "@/domain/audit-engine";

export default async function SettingsPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [
    staffRes,
    costCentersRes,
    refPricesRes,
    coaRes,
    membersRes,
    reviewCountRes,
  ] = await Promise.all([
    supabase
      .from("staff")
      .select(
        "id, name, phone, telegram_user_id, active_cost_center_id, is_active, consent_at",
      )
      .eq("org_id", auth.organization.id)
      .order("name", { ascending: true }),
    supabase
      .from("cost_centers")
      .select("id, type, code, name, start_date, end_date, is_active")
      .eq("org_id", auth.organization.id)
      .order("code", { ascending: true }),
    supabase
      .from("reference_prices")
      .select("id, normalized_name, unit, price, valid_from")
      .eq("org_id", auth.organization.id)
      .order("valid_from", { ascending: false })
      .order("normalized_name", { ascending: true }),
    supabase
      .from("coa")
      .select("id, code, name, category")
      .eq("org_id", auth.organization.id)
      .order("code", { ascending: true }),
    supabase
      .from("members")
      .select("id, full_name, role, phone")
      .eq("org_id", auth.organization.id)
      .order("role", { ascending: true }),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .eq("status", "needs_review"),
  ]);

  const currentSettings: OrganizationSettings = {
    ...DEFAULT_AUDIT_THRESHOLDS,
    ...(auth.organization.settings ?? {}),
  };

  return (
    <DashboardShell
      auth={auth}
      activeNav="settings"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Pengaturan Perusahaan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Kelola staf lapangan, daftar trip/vila, harga acuan, ambang audit, serta lihat daftar pengguna dan kode akun (COA).
        </p>
      </div>

      <SettingsManager
        isOwner={auth.member.role === "owner"}
        staffList={
          (staffRes.data ?? []) as Array<{
            id: string;
            name: string;
            phone: string;
            telegram_user_id: string | null;
            active_cost_center_id: string | null;
            is_active: boolean;
            consent_at: string | null;
          }>
        }
        costCenters={
          (costCentersRes.data ?? []) as Array<
            Pick<
              CostCenterRow,
              "id" | "type" | "code" | "name" | "start_date" | "end_date" | "is_active"
            >
          >
        }
        referencePrices={
          (refPricesRes.data ?? []) as Array<{
            id: string;
            normalized_name: string;
            unit: string;
            price: number;
            valid_from: string;
          }>
        }
        coaList={
          (coaRes.data ?? []) as Array<{
            id: string;
            code: string;
            name: string;
            category: string;
          }>
        }
        members={
          (membersRes.data ?? []) as Array<{
            id: string;
            full_name: string;
            role: "owner" | "finance";
            phone: string | null;
          }>
        }
        initialSettings={currentSettings}
      />
    </DashboardShell>
  );
}

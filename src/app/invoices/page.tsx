import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { CostCenterRow, InvoiceRow } from "@/db/types";
import { InvoiceManager } from "@/app/invoices/invoice-manager";

export default async function InvoicesPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [costCentersRes, invoicesRes, reviewCountRes] = await Promise.all([
    supabase
      .from("cost_centers")
      .select("id, code, name, type")
      .eq("org_id", auth.organization.id)
      .eq("is_active", true)
      .order("code", { ascending: true }),
    supabase
      .from("invoices")
      .select(
        "id, org_id, cost_center_id, type, client_name, amount, issued_date, status, notes, created_at, cost_centers(code, name)",
      )
      .eq("org_id", auth.organization.id)
      .order("issued_date", { ascending: false }),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .eq("status", "needs_review"),
  ]);

  const costCenters = (costCentersRes.data ?? []) as Pick<
    CostCenterRow,
    "id" | "code" | "name" | "type"
  >[];
  const invoices = (invoicesRes.data ?? []) as unknown as InvoiceRow[];

  return (
    <DashboardShell
      auth={auth}
      activeNav="invoices"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Pendapatan & Invoice
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Catat tagihan DP, pelunasan, atau tambahan per trip/vila dan setujui agar masuk perhitungan laba-rugi.
        </p>
      </div>

      <InvoiceManager costCenters={costCenters} invoices={invoices} />
    </DashboardShell>
  );
}

import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import { listReportTemplates } from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import { TemplateManager } from "@/app/templates/template-manager";

export default async function TemplatesPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [templates, reviewCountRes] = await Promise.all([
    listReportTemplates(supabase, auth.organization.id),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .eq("status", "needs_review"),
  ]);

  return (
    <DashboardShell
      auth={auth}
      activeNav="templates"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Template Laporan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Unggah format Excel (.xlsx) perusahaan, periksa penanda atau pemetaan kolom, lalu setujui sebelum dipakai di halaman Laporan.
        </p>
      </div>

      <TemplateManager initialTemplates={templates} />
    </DashboardShell>
  );
}

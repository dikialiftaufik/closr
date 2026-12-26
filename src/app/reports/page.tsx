import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import {
  listReportTemplates,
  loadReportSourceData,
} from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import { buildReportDataset } from "@/domain/reports";
import { buildBuiltinReportTable } from "@/lib/excel-reports";
import { ReportViewer } from "@/app/reports/report-viewer";

export default async function ReportsPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [sourceData, templates, reviewCountRes] = await Promise.all([
    loadReportSourceData(supabase, auth.organization.id),
    listReportTemplates(supabase, auth.organization.id),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .eq("status", "needs_review"),
  ]);

  const initialDataset = buildReportDataset({
    companyName: auth.organization.name,
    period: null,
    costCenterId: null,
    costCenterType: null,
    costCenters: sourceData.costCenters,
    receipts: sourceData.receipts,
    invoices: sourceData.invoices,
  });

  const initialTable = buildBuiltinReportTable({
    reportType: "expense_by_category",
    dataset: initialDataset,
    costCenters: sourceData.costCenters,
    receipts: sourceData.receipts,
    invoices: sourceData.invoices,
    period: null,
    costCenterId: null,
  });

  return (
    <DashboardShell
      auth={auth}
      activeNav="reports"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Laporan Keuangan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pilih template bawaan atau template perusahaan yang sudah disetujui, saring menurut periode dan trip atau vila, lalu pratinjau sebelum mengunduh.
        </p>
      </div>

      <ReportViewer
        availablePeriods={sourceData.availablePeriods}
        costCenters={sourceData.costCenters}
        templates={templates}
        initialPreview={initialTable.preview}
      />
    </DashboardShell>
  );
}

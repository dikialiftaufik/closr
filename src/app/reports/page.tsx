import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { ReportViewer } from "@/app/reports/report-viewer";
import { DashboardShell } from "@/components/dashboard-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/db/auth";
import {
  listReportTemplates,
  loadReportSourceData,
} from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import { buildReportDataset } from "@/domain/reports";
import { buildBuiltinReportTable } from "@/lib/excel-reports";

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
      .in("status", ["needs_review", "failed"]),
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
      <PageHeader
        title="Laporan Keuangan"
        description="Pilih template bawaan atau template perusahaan yang sudah disetujui, saring menurut periode dan trip atau vila, lalu pratinjau sebelum mengunduh."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/templates">
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              <span>Kelola Template</span>
            </Link>
          </Button>
        }
      />

      <ReportViewer
        availablePeriods={sourceData.availablePeriods}
        costCenters={sourceData.costCenters}
        templates={templates}
        initialPreview={initialTable.preview}
      />
    </DashboardShell>
  );
}

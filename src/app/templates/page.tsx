import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TemplateManager } from "@/app/templates/template-manager";
import { DashboardShell } from "@/components/dashboard-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { requireMember } from "@/db/auth";
import { listReportTemplates } from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";

export default async function TemplatesPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [templates, reviewCountRes] = await Promise.all([
    listReportTemplates(supabase, auth.organization.id),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .in("status", ["needs_review", "failed"]),
  ]);

  return (
    <DashboardShell
      auth={auth}
      activeNav="templates"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <PageHeader
        title="Template Laporan"
        description="Unggah format Excel (.xlsx) perusahaan, periksa penanda atau pemetaan kolom, lalu setujui sebelum dipakai di halaman Laporan."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/reports">
              <span>Buka Halaman Laporan</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        }
      />

      <TemplateManager initialTemplates={templates} />
    </DashboardShell>
  );
}

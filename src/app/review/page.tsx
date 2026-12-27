import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { escalateStaleClarifications } from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { ReceiptFlag, ReceiptStatus } from "@/db/types";
import { formatDateId, formatDateTimeId, formatRupiah } from "@/lib/format";

interface ReviewQueueRow {
  id: string;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  status: ReceiptStatus;
  flag: ReceiptFlag;
  created_at: string;
  cost_centers: { code: string; name: string } | null;
  vendors: { name: string } | null;
  staff: { name: string } | null;
  audit_findings: Array<{
    id: string;
    rule_id: string;
    severity: "info" | "yellow" | "red";
    message: string;
  }>;
}

const FLAG_PRIORITY: Record<ReceiptFlag, number> = {
  red: 0,
  yellow: 1,
  green: 2,
};

export default async function ReviewQueuePage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  await escalateStaleClarifications(supabase, auth.organization.id);

  const { data } = await supabase
    .from("receipts")
    .select(
      "id, doc_date, total_amount, category, status, flag, created_at, cost_centers(code, name), vendors(name), staff(name), audit_findings(id, rule_id, severity, message)",
    )
    .eq("org_id", auth.organization.id)
    .in("status", ["needs_review", "failed"])
    .order("created_at", { ascending: true });

  const items = ((data ?? []) as unknown as ReviewQueueRow[]).sort((a, b) => {
    const rankDiff = FLAG_PRIORITY[a.flag] - FLAG_PRIORITY[b.flag];
    if (rankDiff !== 0) return rankDiff;
    return a.created_at.localeCompare(b.created_at);
  });

  const redCount = items.filter((i) => i.flag === "red").length;
  const yellowCount = items.filter((i) => i.flag === "yellow").length;
  const failedCount = items.filter((i) => i.status === "failed").length;

  return (
    <DashboardShell
      auth={auth}
      activeNav="review"
      pendingReviewCount={items.length}
    >
      <PageHeader
        title="Antrean Tinjauan"
        description="Diurutkan dari Risiko Tinggi terlebih dahulu, lalu yang paling lama menunggu keputusan."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="rounded-lg border-danger/25 bg-danger-bg px-3 py-1 text-xs font-medium tabular-nums text-danger"
            >
              Risiko Tinggi: {redCount}
            </Badge>
            <Badge
              variant="outline"
              className="rounded-lg border-warning/25 bg-warning-bg px-3 py-1 text-xs font-medium tabular-nums text-warning"
            >
              Perlu Cek: {yellowCount}
            </Badge>
            {failedCount > 0 && (
              <Badge
                variant="outline"
                className="rounded-lg border-danger/25 bg-danger-bg px-3 py-1 text-xs font-medium tabular-nums text-danger"
              >
                Gagal Ekstraksi: {failedCount}
              </Badge>
            )}
          </div>
        }
      />

      {items.length === 0 ? (
        <EmptyState
          Icon={CheckCircle2}
          iconClassName="bg-success-bg text-success"
          title="Tidak ada yang perlu ditinjau."
          description="Semua nota berisiko sudah diputuskan. Buka Daftar Nota untuk melihat riwayat lengkap."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/receipts">Buka Daftar Nota</Link>
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((item) => {
            const actionableFindings = item.audit_findings.filter(
              (f) => f.severity !== "info",
            );
            const hasOverBudget = actionableFindings.some(
              (f) => f.rule_id === "B-01",
            );

            return (
              <Card
                key={item.id}
                className="transition-colors hover:border-primary/30"
              >
                <CardContent className="flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <FlagBadge flag={item.flag} />
                        {item.status === "failed" && (
                          <Badge
                            variant="outline"
                            className="rounded-full border-danger/30 bg-danger-bg text-[11px] font-medium text-danger"
                          >
                            Gagal Ekstraksi AI
                          </Badge>
                        )}
                        {hasOverBudget && (
                          <Badge
                            variant="outline"
                            className="rounded-full border-danger/30 bg-danger-bg text-[11px] font-medium text-danger"
                          >
                            Perlu Persetujuan Pemilik Usaha
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {item.cost_centers?.code ?? "Tanpa kode"}
                          {item.category ? ` · ${item.category}` : ""}
                        </span>
                      </div>

                      <h2 className="text-base font-semibold text-foreground">
                        {item.vendors?.name ?? "Vendor belum terbaca"}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          Tanggal nota:{" "}
                          {item.doc_date ? formatDateId(item.doc_date) : "—"}
                        </span>
                        {item.staff?.name && (
                          <span>Pengirim: {item.staff.name}</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" aria-hidden="true" />
                          Masuk {formatDateTimeId(item.created_at)}
                        </span>
                      </div>
                    </div>

                    <div className="flex w-full items-center justify-between gap-4 border-t border-border pt-3 sm:w-auto sm:justify-end sm:border-t-0 sm:pt-0">
                      <div className="text-left sm:text-right">
                        <p className="text-xs text-muted-foreground">
                          Total Nota
                        </p>
                        <p className="text-lg font-semibold tabular-nums text-foreground">
                          {item.total_amount !== null
                            ? formatRupiah(Number(item.total_amount))
                            : "—"}
                        </p>
                      </div>
                      <Button asChild size="sm">
                        <Link href={`/receipts/${item.id}`}>
                          <span>Tinjau</span>
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </div>

                  {item.status === "failed" &&
                    actionableFindings.length === 0 && (
                      <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                        Ekstraksi AI belum berhasil membaca nota ini. Buka
                        detail nota untuk melihat foto asli dan melengkapi data
                        secara manual.
                      </div>
                    )}

                  {actionableFindings.length > 0 && (
                    <ul
                      aria-label="Temuan audit"
                      className="flex flex-col gap-2 border-t border-border pt-3"
                    >
                      {actionableFindings.map((finding) => (
                        <li
                          key={finding.id}
                          className="flex items-start gap-2.5 text-xs text-foreground/90"
                        >
                          <Badge
                            variant="outline"
                            className={`mt-0.5 shrink-0 rounded px-1.5 py-0 font-mono text-[11px] font-semibold ${
                              finding.severity === "red"
                                ? "border-danger/30 bg-danger-bg text-danger"
                                : "border-warning/30 bg-warning-bg text-warning"
                            }`}
                          >
                            {finding.rule_id}
                          </Badge>
                          <span className="leading-relaxed">
                            {finding.message}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </DashboardShell>
  );
}

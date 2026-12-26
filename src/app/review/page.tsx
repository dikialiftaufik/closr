import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import { escalateStaleClarifications } from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { ReceiptFlag } from "@/db/types";
import { formatDateId, formatDateTimeId, formatRupiah } from "@/lib/format";

interface ReviewQueueRow {
  id: string;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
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
      "id, doc_date, total_amount, category, flag, created_at, cost_centers(code, name), vendors(name), staff(name), audit_findings(id, rule_id, severity, message)",
    )
    .eq("org_id", auth.organization.id)
    .eq("status", "needs_review")
    .order("created_at", { ascending: true });

  const items = ((data ?? []) as unknown as ReviewQueueRow[]).sort((a, b) => {
    const rankDiff = FLAG_PRIORITY[a.flag] - FLAG_PRIORITY[b.flag];
    if (rankDiff !== 0) return rankDiff;
    return a.created_at.localeCompare(b.created_at);
  });

  const redCount = items.filter((i) => i.flag === "red").length;
  const yellowCount = items.filter((i) => i.flag === "yellow").length;

  return (
    <DashboardShell
      auth={auth}
      activeNav="review"
      pendingReviewCount={items.length}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Antrean Tinjauan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Diurutkan dari Risiko Tinggi terlebih dahulu, lalu yang paling lama
            menunggu keputusan.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="rounded-md border border-danger/30 bg-red-50 px-2.5 py-1 font-medium text-danger tabular-nums">
            Risiko Tinggi: {redCount}
          </span>
          <span className="rounded-md border border-warning/30 bg-warning-bg px-2.5 py-1 font-medium text-warning tabular-nums">
            Perlu Cek: {yellowCount}
          </span>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-surface px-6 py-14 text-center">
          <CheckCircle2
            className="mx-auto h-9 w-9 text-success"
            aria-hidden="true"
          />
          <p className="mt-3 text-base font-medium text-foreground">
            Tidak ada yang perlu ditinjau.
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Semua nota berisiko sudah diputuskan. Cek{" "}
            <Link href="/receipts" className="text-primary hover:underline">
              Daftar Nota
            </Link>{" "}
            untuk melihat riwayat lengkap.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const actionableFindings = item.audit_findings.filter(
              (f) => f.severity !== "info",
            );
            const hasOverBudget = actionableFindings.some(
              (f) => f.rule_id === "B-01",
            );

            return (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 bg-surface p-5 transition-colors hover:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <FlagBadge flag={item.flag} />
                      {hasOverBudget && (
                        <span className="rounded-full border border-danger/30 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-danger">
                          Perlu Persetujuan Pemilik Usaha
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
                        {item.cost_centers?.code ?? "Tanpa kode"}
                        {item.category ? ` · ${item.category}` : ""}
                      </span>
                    </div>

                    <h2 className="text-base font-semibold text-foreground">
                      {item.vendors?.name ?? "Vendor belum terbaca"}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        Tanggal nota:{" "}
                        {item.doc_date ? formatDateId(item.doc_date) : "—"}
                      </span>
                      {item.staff?.name && (
                        <span>Pengirim: {item.staff.name}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Masuk {formatDateTimeId(item.created_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Total Nota</p>
                      <p className="text-lg font-semibold tabular-nums text-foreground">
                        {item.total_amount !== null
                          ? formatRupiah(Number(item.total_amount))
                          : "—"}
                      </p>
                    </div>
                    <Link
                      href={`/receipts/${item.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <span>Tinjau</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {actionableFindings.length > 0 && (
                  <ul
                    aria-label="Temuan audit"
                    className="mt-4 space-y-1.5 border-t border-slate-100 pt-3"
                  >
                    {actionableFindings.map((finding) => (
                      <li
                        key={finding.id}
                        className="flex items-start gap-2 text-xs text-slate-700"
                      >
                        <span
                          className={`mt-0.5 inline-block shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                            finding.severity === "red"
                              ? "bg-red-100 text-danger"
                              : "bg-warning-bg text-warning"
                          }`}
                        >
                          {finding.rule_id}
                        </span>
                        <span>{finding.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </DashboardShell>
  );
}

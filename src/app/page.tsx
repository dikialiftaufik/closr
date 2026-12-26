import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  OctagonAlert,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import { StatusBadge } from "@/components/status-badge";
import { escalateStaleClarifications } from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { ReceiptFlag, ReceiptStatus } from "@/db/types";
import { calculateBudgetSummary } from "@/domain/budget";
import { formatDateId, formatRupiah } from "@/lib/format";

interface ReceiptRowView {
  id: string;
  receipt_number: string | null;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  cost_center_id: string | null;
  status: ReceiptStatus;
  flag: ReceiptFlag;
  created_at: string;
  cost_centers: { code: string; name: string } | null;
  vendors: { name: string } | null;
}

interface BudgetJoinRow {
  id: string;
  cost_center_id: string;
  category: string;
  month: string | null;
  amount: number;
  cost_centers: { code: string; name: string; type: "trip" | "villa" } | null;
}

export default async function HomePage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  await escalateStaleClarifications(supabase, auth.organization.id);

  const [allReceiptsRes, budgetsRes] = await Promise.all([
    supabase
      .from("receipts")
      .select(
        "id, receipt_number, doc_date, total_amount, category, cost_center_id, status, flag, created_at, cost_centers(code, name), vendors(name)",
      )
      .eq("org_id", auth.organization.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("budgets")
      .select(
        "id, cost_center_id, category, month, amount, cost_centers(code, name, type)",
      )
      .eq("org_id", auth.organization.id),
  ]);

  const allReceipts = (allReceiptsRes.data ?? []) as unknown as ReceiptRowView[];
  const recentReceipts = allReceipts.slice(0, 10);

  const reviewQueue = allReceipts.filter((r) => r.status === "needs_review");
  const redQueueCount = reviewQueue.filter((r) => r.flag === "red").length;
  const yellowQueueCount = reviewQueue.filter((r) => r.flag === "yellow").length;
  const hangingReceipts = allReceipts.filter(
    (r) =>
      r.status === "needs_clarification" ||
      r.status === "revision_requested" ||
      r.status === "failed",
  );

  const budgets = (budgetsRes.data ?? []) as unknown as BudgetJoinRow[];
  const receiptsForBudget = allReceipts.map((r) => ({
    costCenterId: r.cost_center_id,
    category: r.category,
    docDate: r.doc_date,
    totalAmount: r.total_amount !== null ? Number(r.total_amount) : null,
    status: r.status,
  }));

  const budgetSummaries = budgets
    .filter((b) => b.cost_centers !== null)
    .map((b) =>
      calculateBudgetSummary({
        budgetId: b.id,
        costCenterId: b.cost_center_id,
        costCenterCode: b.cost_centers!.code,
        costCenterName: b.cost_centers!.name,
        costCenterType: b.cost_centers!.type,
        category: b.category,
        month: b.month,
        budgetAmount: Number(b.amount),
        receipts: receiptsForBudget,
        infoPct: auth.organization.settings?.budget_info_pct,
        warnPct: auth.organization.settings?.budget_warn_pct,
        redPct: auth.organization.settings?.budget_red_pct,
      }),
    );

  const tightBudgets = budgetSummaries
    .filter((b) => b.statusLevel !== "ok")
    .sort((a, b) => b.usedPct - a.usedPct);

  return (
    <DashboardShell
      auth={auth}
      activeNav="home"
      pendingReviewCount={reviewQueue.length}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Ringkasan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau antrean tinjauan, anggaran hampir habis, dan nota menggantung{" "}
            {auth.organization.name}.
          </p>
        </div>
        {reviewQueue.length > 0 && (
          <Link
            href="/review"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span>Buka Antrean ({reviewQueue.length})</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>

      <section
        aria-label="Ringkasan antrean dan anggaran"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Link
          href="/review"
          className="group rounded-xl border border-slate-200 bg-surface p-5 transition-colors hover:border-danger/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">Antrean Risiko Tinggi</span>
            <OctagonAlert className="h-4 w-4 text-danger" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {redQueueCount}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Prioritas utama untuk diputuskan
          </p>
        </Link>

        <Link
          href="/review"
          className="group rounded-xl border border-slate-200 bg-surface p-5 transition-colors hover:border-warning/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">Antrean Perlu Cek</span>
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {yellowQueueCount}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Menunggu verifikasi tim keuangan
          </p>
        </Link>

        <Link
          href="/budgets"
          className="group rounded-xl border border-slate-200 bg-surface p-5 transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">Anggaran Hampir Habis</span>
            <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {tightBudgets.length}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Pemakaian di atas 80% plafon
          </p>
        </Link>

        <Link
          href="/receipts?status=needs_clarification"
          className="group rounded-xl border border-slate-200 bg-surface p-5 transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="flex items-center justify-between text-slate-600">
            <span className="text-xs font-medium">Nota Menggantung</span>
            <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {hangingReceipts.length}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Klarifikasi, revisi, atau gagal baca
          </p>
        </Link>
      </section>

      {tightBudgets.length > 0 && (
        <section
          aria-label="Anggaran hampir habis"
          className="rounded-xl border border-slate-200 bg-surface p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-foreground">
              Anggaran Perlu Perhatian
            </h2>
            <Link
              href="/budgets"
              className="text-xs font-medium text-primary hover:underline"
            >
              Lihat semua anggaran
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {tightBudgets.slice(0, 4).map((b) => (
              <div
                key={b.budgetId}
                className="rounded-lg border border-slate-200 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {b.costCenterCode} ·{" "}
                    <span className="capitalize">{b.category}</span>
                  </p>
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      b.statusLevel === "over"
                        ? "text-danger"
                        : b.statusLevel === "warning"
                          ? "text-warning"
                          : "text-amber-700"
                    }`}
                  >
                    {b.usedPct}%
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      b.statusLevel === "over"
                        ? "bg-danger"
                        : b.statusLevel === "warning"
                          ? "bg-warning"
                          : "bg-amber-500"
                    }`}
                    style={{ width: `${Math.min(b.usedPct, 100)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs tabular-nums text-slate-600">
                  Terpakai {formatRupiah(b.spentAmount)} dari{" "}
                  {formatRupiah(b.budgetAmount)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section
        aria-label="Daftar nota terbaru"
        className="overflow-hidden rounded-xl border border-slate-200 bg-surface"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ReceiptText className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">
              Nota Terbaru
            </h2>
          </div>
          <Link
            href="/receipts"
            className="text-xs font-medium text-primary hover:underline"
          >
            Lihat semua ({allReceipts.length})
          </Link>
        </div>

        {recentReceipts.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-600">
            Belum ada nota masuk. Kirim foto nota pertama lewat chat.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3">Vendor</th>
                  <th className="px-5 py-3">Trip / Vila</th>
                  <th className="px-5 py-3">Tingkat Risiko</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recentReceipts.map((receipt) => (
                  <tr key={receipt.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 text-slate-700">
                      {receipt.doc_date ? formatDateId(receipt.doc_date) : "—"}
                    </td>
                    <td className="px-5 py-3 font-medium text-foreground">
                      <Link
                        href={`/receipts/${receipt.id}`}
                        className="text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        {receipt.vendors?.name ?? "Belum terbaca"}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-slate-700">
                      {receipt.cost_centers?.code ?? "—"}
                    </td>
                    <td className="px-5 py-3">
                      <FlagBadge flag={receipt.flag} />
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={receipt.status} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums text-foreground">
                      {receipt.total_amount !== null
                        ? formatRupiah(Number(receipt.total_amount))
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}

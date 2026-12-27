import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  OctagonAlert,
  ReceiptText,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { StatCard } from "@/components/ui/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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

  const reviewQueue = allReceipts.filter(
    (r) => r.status === "needs_review" || r.status === "failed",
  );
  const redQueueCount = reviewQueue.filter((r) => r.flag === "red").length;
  const yellowQueueCount = reviewQueue.filter((r) => r.flag === "yellow").length;
  const hangingReceipts = allReceipts.filter(
    (r) =>
      r.status === "needs_clarification" ||
      r.status === "revision_requested" ||
      r.status === "failed",
  );

  const totalCount = allReceipts.length;
  const safeCount = allReceipts.filter((r) => r.flag === "green").length;
  const warnCount = allReceipts.filter((r) => r.flag === "yellow").length;
  const highRiskCount = allReceipts.filter((r) => r.flag === "red").length;
  const totalApprovedAmount = allReceipts
    .filter((r) => r.status === "auto_recorded" || r.status === "approved")
    .reduce((acc, r) => acc + (r.total_amount ? Number(r.total_amount) : 0), 0);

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

  const safePct = totalCount > 0 ? Math.round((safeCount / totalCount) * 100) : 0;
  const warnPct = totalCount > 0 ? Math.round((warnCount / totalCount) * 100) : 0;
  const highRiskPct =
    totalCount > 0 ? Math.max(0, 100 - safePct - warnPct) : 0;

  return (
    <DashboardShell
      auth={auth}
      activeNav="home"
      pendingReviewCount={reviewQueue.length}
    >
      <PageHeader
        title="Ringkasan"
        description={`Pantau antrean tinjauan, kesehatan anggaran, dan nota terbaru ${auth.organization.name}.`}
        actions={
          reviewQueue.length > 0 ? (
            <Button asChild>
              <Link href="/review">
                <span>Buka Antrean ({reviewQueue.length})</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href="/receipts">
                <span>Lihat Daftar Nota</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          )
        }
      />

      <section
        aria-label="Ringkasan antrean dan anggaran"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          label="Antrean Risiko Tinggi"
          value={redQueueCount}
          helper="Prioritas utama untuk diputuskan"
          Icon={OctagonAlert}
          tone={redQueueCount > 0 ? "danger" : "default"}
          href="/review"
        />
        <StatCard
          label="Antrean Perlu Cek"
          value={yellowQueueCount}
          helper="Menunggu verifikasi tim keuangan"
          Icon={AlertTriangle}
          tone={yellowQueueCount > 0 ? "warning" : "default"}
          href="/review"
        />
        <StatCard
          label="Anggaran Hampir Habis"
          value={tightBudgets.length}
          helper="Pemakaian di atas 80% plafon"
          Icon={Wallet}
          tone={tightBudgets.length > 0 ? "primary" : "default"}
          href="/budgets"
        />
        <StatCard
          label="Nota Menggantung"
          value={hangingReceipts.length}
          helper="Klarifikasi, revisi, atau gagal baca"
          Icon={Clock}
          tone="default"
          href="/receipts?status=needs_clarification"
        />
      </section>

      <section
        aria-label="Distribusi risiko dan perhatian anggaran"
        className="grid gap-4 lg:grid-cols-5"
      >
        <Card className="lg:col-span-3">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <CardTitle className="text-base">
                  Distribusi Tingkat Risiko Nota
                </CardTitle>
                <CardDescription>
                  Total tercatat otomatis &amp; disetujui:{" "}
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatRupiah(totalApprovedAmount)}
                  </span>
                </CardDescription>
              </div>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                {totalCount} total nota
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {totalCount === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                Belum ada nota masuk untuk dihitung distribusinya.
              </p>
            ) : (
              <>
                <div
                  className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
                  role="img"
                  aria-label={`Aman ${safePct}%, Perlu Cek ${warnPct}%, Risiko Tinggi ${highRiskPct}%`}
                >
                  {safeCount > 0 && (
                    <div
                      className="h-full bg-success transition-all duration-300"
                      style={{ width: `${safePct}%` }}
                    />
                  )}
                  {warnCount > 0 && (
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${warnPct}%` }}
                    />
                  )}
                  {highRiskCount > 0 && (
                    <div
                      className="h-full bg-danger transition-all duration-300"
                      style={{ width: `${highRiskPct}%` }}
                    />
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Link
                    href="/receipts?flag=green"
                    className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 transition-colors hover:bg-muted/60"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full bg-success"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-foreground">
                        Aman
                      </span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {safeCount}
                    </span>
                  </Link>

                  <Link
                    href="/receipts?flag=yellow"
                    className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 transition-colors hover:bg-muted/60"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full bg-amber-500"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-foreground">
                        Perlu Cek
                      </span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {warnCount}
                    </span>
                  </Link>

                  <Link
                    href="/receipts?flag=red"
                    className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 transition-colors hover:bg-muted/60"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full bg-danger"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-foreground">
                        Risiko Tinggi
                      </span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {highRiskCount}
                    </span>
                  </Link>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">
                Anggaran Perlu Perhatian
              </CardTitle>
              <Link
                href="/budgets"
                className="text-xs font-medium text-primary hover:underline"
              >
                Lihat semua
              </Link>
            </div>
            <CardDescription>
              Pos dengan pemakaian mendekati atau melewati plafon
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {tightBudgets.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/30 p-3.5 text-xs text-muted-foreground">
                <ShieldCheck
                  className="size-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>Semua pos anggaran masih dalam batas aman.</span>
              </div>
            ) : (
              tightBudgets.slice(0, 3).map((b) => (
                <div
                  key={b.budgetId}
                  className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/20 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-foreground">
                      {b.costCenterCode} ·{" "}
                      <span className="capitalize">{b.category}</span>
                    </p>
                    <span
                      className={`shrink-0 text-xs font-semibold tabular-nums ${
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
                  <Progress
                    value={Math.min(b.usedPct, 100)}
                    className={`h-2 ${
                      b.statusLevel === "over"
                        ? "[&>[data-slot=progress-indicator]]:bg-danger"
                        : b.statusLevel === "warning"
                          ? "[&>[data-slot=progress-indicator]]:bg-warning"
                          : "[&>[data-slot=progress-indicator]]:bg-amber-500"
                    }`}
                  />
                  <p className="text-xs tabular-nums text-muted-foreground">
                    Terpakai {formatRupiah(b.spentAmount)} dari{" "}
                    {formatRupiah(b.budgetAmount)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-primary">
              <ReceiptText className="size-4" aria-hidden="true" />
            </span>
            <div>
              <CardTitle className="text-base">Nota Terbaru</CardTitle>
              <CardDescription>
                10 nota terakhir yang masuk lewat chat
              </CardDescription>
            </div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/receipts">Lihat semua ({allReceipts.length})</Link>
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {recentReceipts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                Icon={ReceiptText}
                title="Belum ada nota masuk"
                description="Kirim foto nota pertama lewat chat agar langsung terbaca dan tercatat di sini."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="px-5">Tanggal</TableHead>
                    <TableHead className="px-5">Vendor</TableHead>
                    <TableHead className="px-5">Trip / Vila</TableHead>
                    <TableHead className="px-5">Tingkat Risiko</TableHead>
                    <TableHead className="px-5">Status</TableHead>
                    <TableHead className="px-5 text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentReceipts.map((receipt) => (
                    <TableRow key={receipt.id}>
                      <TableCell className="whitespace-nowrap px-5 text-muted-foreground">
                        {receipt.doc_date
                          ? formatDateId(receipt.doc_date)
                          : "-"}
                      </TableCell>
                      <TableCell className="px-5 font-medium">
                        <Link
                          href={`/receipts/${receipt.id}`}
                          className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {receipt.vendors?.name ?? "Belum terbaca"}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-5 text-muted-foreground">
                        {receipt.cost_centers?.code ?? "-"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-5">
                        <FlagBadge flag={receipt.flag} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-5">
                        <StatusBadge status={receipt.status} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-5 text-right font-medium tabular-nums text-foreground">
                        {receipt.total_amount !== null
                          ? formatRupiah(Number(receipt.total_amount))
                          : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

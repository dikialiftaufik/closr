import { DashboardShell } from "@/components/dashboard-shell";
import { escalateStaleClarifications } from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { CostCenterType, ReceiptStatus } from "@/db/types";
import {
  calculateBudgetSummary,
  type ReceiptForBudgetCalc,
} from "@/domain/budget";
import { formatRupiah } from "@/lib/format";
import {
  BudgetManager,
  type BudgetCostCenterOption,
} from "./budget-manager";

interface BudgetJoinRow {
  id: string;
  cost_center_id: string;
  category: string;
  month: string | null;
  amount: number;
  cost_centers: {
    code: string;
    name: string;
    type: CostCenterType;
  } | null;
}

interface ReceiptBudgetRow {
  cost_center_id: string | null;
  category: string | null;
  doc_date: string | null;
  total_amount: number | null;
  status: ReceiptStatus;
}

const DEFAULT_CATEGORIES = [
  "konsumsi",
  "transport",
  "akomodasi",
  "tiket",
  "operasional",
  "utilitas",
  "perawatan",
  "lainnya",
];

export default async function BudgetsPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  await escalateStaleClarifications(supabase, auth.organization.id);

  const [budgetsRes, costCentersRes, receiptsRes, coaRes] = await Promise.all([
    supabase
      .from("budgets")
      .select(
        "id, cost_center_id, category, month, amount, cost_centers(code, name, type)",
      )
      .eq("org_id", auth.organization.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("cost_centers")
      .select("id, code, name, type, is_active")
      .eq("org_id", auth.organization.id)
      .order("code", { ascending: true }),
    supabase
      .from("receipts")
      .select("cost_center_id, category, doc_date, total_amount, status")
      .eq("org_id", auth.organization.id),
    supabase
      .from("coa")
      .select("category")
      .eq("org_id", auth.organization.id),
  ]);

  const budgetRows = (budgetsRes.data ?? []) as unknown as BudgetJoinRow[];
  const costCenters = (costCentersRes.data ?? []) as BudgetCostCenterOption[];
  const receiptRows = (receiptsRes.data ?? []) as ReceiptBudgetRow[];
  const coaRows = (coaRes.data ?? []) as Array<{ category: string }>;

  const pendingReviewCount = receiptRows.filter(
    (r) => r.status === "needs_review",
  ).length;

  const receiptsForCalc: ReceiptForBudgetCalc[] = receiptRows.map((r) => ({
    costCenterId: r.cost_center_id,
    category: r.category,
    docDate: r.doc_date,
    totalAmount: r.total_amount !== null ? Number(r.total_amount) : null,
    status: r.status,
  }));

  const summaries = budgetRows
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
        receipts: receiptsForCalc,
        infoPct: auth.organization.settings?.budget_info_pct,
        warnPct: auth.organization.settings?.budget_warn_pct,
        redPct: auth.organization.settings?.budget_red_pct,
      }),
    )
    .sort((a, b) => {
      const codeDiff = a.costCenterCode.localeCompare(b.costCenterCode);
      if (codeDiff !== 0) return codeDiff;
      return a.category.localeCompare(b.category);
    });

  const totalBudget = summaries.reduce((acc, s) => acc + s.budgetAmount, 0);
  const totalSpent = summaries.reduce((acc, s) => acc + s.spentAmount, 0);
  const totalPending = summaries.reduce((acc, s) => acc + s.pendingAmount, 0);
  const totalRemaining = totalBudget - totalSpent;

  const categorySuggestions = Array.from(
    new Set([
      ...DEFAULT_CATEGORIES,
      ...coaRows.map((c) => c.category.trim().toLowerCase()).filter(Boolean),
    ]),
  );

  return (
    <DashboardShell
      auth={auth}
      activeNav="budgets"
      pendingReviewCount={pendingReviewCount}
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Anggaran
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pantau pemakaian anggaran per trip dan per vila. Nota yang masih
          menunggu tinjauan atau klarifikasi dihitung terpisah pada kolom
          Tertahan.
        </p>
      </div>

      <section
        aria-label="Ringkasan total anggaran"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-slate-200 bg-surface p-5">
          <p className="text-xs font-medium text-slate-600">Total Anggaran</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {formatRupiah(totalBudget)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summaries.length} pos anggaran aktif
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-surface p-5">
          <p className="text-xs font-medium text-slate-600">Terpakai</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
            {formatRupiah(totalSpent)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Disetujui dan tercatat otomatis
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-surface p-5">
          <p className="text-xs font-medium text-slate-600">Tertahan</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-warning">
            {formatRupiah(totalPending)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Menunggu tinjauan atau klarifikasi
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-surface p-5">
          <p className="text-xs font-medium text-slate-600">Sisa Anggaran</p>
          <p
            className={`mt-2 text-2xl font-semibold tabular-nums ${
              totalRemaining < 0 ? "text-danger" : "text-success"
            }`}
          >
            {formatRupiah(totalRemaining)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Total anggaran dikurangi terpakai
          </p>
        </div>
      </section>

      <BudgetManager
        role={auth.member.role}
        summaries={summaries}
        costCenters={costCenters}
        categorySuggestions={categorySuggestions}
      />
    </DashboardShell>
  );
}

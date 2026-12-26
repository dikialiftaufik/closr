import type { ReceiptStatus } from "./receipt-status";

export interface BudgetRowSummary {
  budgetId: string;
  costCenterId: string;
  costCenterCode: string;
  costCenterName: string;
  costCenterType: "trip" | "villa";
  category: string;
  month: string | null;
  budgetAmount: number;
  spentAmount: number;
  pendingAmount: number;
  remainingAmount: number;
  usedPct: number;
  statusLevel: "ok" | "info" | "warning" | "over";
}

export interface ReceiptForBudgetCalc {
  costCenterId: string | null;
  category: string | null;
  docDate: string | null;
  totalAmount: number | null;
  status: ReceiptStatus;
}

const SPENT_STATUSES: ReadonlySet<ReceiptStatus> = new Set([
  "approved",
  "auto_recorded",
]);

const PENDING_STATUSES: ReadonlySet<ReceiptStatus> = new Set([
  "needs_review",
  "needs_clarification",
]);

export function normalizeCategoryKey(category: string | null): string {
  return (category ?? "lainnya").trim().toLowerCase() || "lainnya";
}

export function extractMonthKey(docDate: string | null): string | null {
  if (!docDate || docDate.length < 7) return null;
  return docDate.slice(0, 7);
}

export function calculateBudgetSummary(input: {
  budgetId: string;
  costCenterId: string;
  costCenterCode: string;
  costCenterName: string;
  costCenterType: "trip" | "villa";
  category: string;
  month: string | null;
  budgetAmount: number;
  receipts: ReceiptForBudgetCalc[];
  infoPct?: number;
  warnPct?: number;
  redPct?: number;
}): BudgetRowSummary {
  const targetCategory = normalizeCategoryKey(input.category);
  let spentAmount = 0;
  let pendingAmount = 0;

  for (const r of input.receipts) {
    if (r.costCenterId !== input.costCenterId) continue;
    if (r.totalAmount === null) continue;
    if (normalizeCategoryKey(r.category) !== targetCategory) continue;
    if (input.month && extractMonthKey(r.docDate) !== input.month) continue;

    if (SPENT_STATUSES.has(r.status)) {
      spentAmount += r.totalAmount;
    } else if (PENDING_STATUSES.has(r.status)) {
      pendingAmount += r.totalAmount;
    }
  }

  const remainingAmount = input.budgetAmount - spentAmount;
  const usedPct =
    input.budgetAmount === 0
      ? spentAmount > 0
        ? 100
        : 0
      : (spentAmount / input.budgetAmount) * 100;

  const infoPct = input.infoPct ?? 80;
  const warnPct = input.warnPct ?? 90;
  const redPct = input.redPct ?? 100;

  let statusLevel: "ok" | "info" | "warning" | "over" = "ok";
  if (usedPct > redPct) {
    statusLevel = "over";
  } else if (usedPct > warnPct) {
    statusLevel = "warning";
  } else if (usedPct > infoPct) {
    statusLevel = "info";
  }

  return {
    budgetId: input.budgetId,
    costCenterId: input.costCenterId,
    costCenterCode: input.costCenterCode,
    costCenterName: input.costCenterName,
    costCenterType: input.costCenterType,
    category: input.category,
    month: input.month,
    budgetAmount: input.budgetAmount,
    spentAmount,
    pendingAmount,
    remainingAmount,
    usedPct: Number(usedPct.toFixed(1)),
    statusLevel,
  };
}

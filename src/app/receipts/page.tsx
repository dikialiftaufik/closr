import Link from "next/link";
import { Filter, ReceiptText, Search, X } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import {
  RECEIPT_STATUS_LABELS,
  StatusBadge,
} from "@/components/status-badge";
import { escalateStaleClarifications } from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { ReceiptFlag, ReceiptStatus } from "@/db/types";
import { formatDateId, formatRupiah } from "@/lib/format";

interface ReceiptListRow {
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

interface CostCenterOption {
  id: string;
  code: string;
  name: string;
}

const VALID_FLAGS: ReadonlySet<ReceiptFlag> = new Set([
  "red",
  "yellow",
  "green",
]);

const VALID_STATUSES: ReadonlySet<ReceiptStatus> = new Set([
  "received",
  "extracting",
  "auto_recorded",
  "needs_clarification",
  "needs_review",
  "approved",
  "rejected",
  "revision_requested",
  "failed",
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function readSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const val = params[key];
  if (Array.isArray(val)) return (val[0] ?? "").trim();
  return (val ?? "").trim();
}

function getMonthDateRange(month: string): { start: string; end: string } {
  const [yearStr = "1970", monthStr = "01"] = month.split("-");
  const year = Number.parseInt(yearStr, 10);
  const mon = Number.parseInt(monthStr, 10);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();
  const resolvedParams = await searchParams;

  await escalateStaleClarifications(supabase, auth.organization.id);

  const rawMonth = readSingleParam(resolvedParams, "month");
  const monthFilter = MONTH_REGEX.test(rawMonth) ? rawMonth : "";

  const rawCostCenterId = readSingleParam(resolvedParams, "costCenterId");
  const costCenterFilter = UUID_REGEX.test(rawCostCenterId)
    ? rawCostCenterId
    : "";

  const rawFlag = readSingleParam(resolvedParams, "flag");
  const flagFilter = VALID_FLAGS.has(rawFlag as ReceiptFlag)
    ? (rawFlag as ReceiptFlag)
    : "";

  const rawStatus = readSingleParam(resolvedParams, "status");
  const statusFilter = VALID_STATUSES.has(rawStatus as ReceiptStatus)
    ? (rawStatus as ReceiptStatus)
    : "";

  const queryFilter = readSingleParam(resolvedParams, "q");

  let receiptsQuery = supabase
    .from("receipts")
    .select(
      "id, receipt_number, doc_date, total_amount, category, cost_center_id, status, flag, created_at, cost_centers(code, name), vendors(name)",
    )
    .eq("org_id", auth.organization.id)
    .order("created_at", { ascending: false });

  if (monthFilter) {
    const { start, end } = getMonthDateRange(monthFilter);
    receiptsQuery = receiptsQuery.gte("doc_date", start).lte("doc_date", end);
  }
  if (costCenterFilter) {
    receiptsQuery = receiptsQuery.eq("cost_center_id", costCenterFilter);
  }
  if (flagFilter) {
    receiptsQuery = receiptsQuery.eq("flag", flagFilter);
  }
  if (statusFilter) {
    receiptsQuery = receiptsQuery.eq("status", statusFilter);
  }

  const [receiptsRes, costCentersRes, pendingReviewRes] = await Promise.all([
    receiptsQuery,
    supabase
      .from("cost_centers")
      .select("id, code, name")
      .eq("org_id", auth.organization.id)
      .order("code", { ascending: true }),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .eq("status", "needs_review"),
  ]);

  const allMatchingRows = (receiptsRes.data ?? []) as unknown as ReceiptListRow[];
  const costCenters = (costCentersRes.data ?? []) as CostCenterOption[];
  const pendingReviewCount = pendingReviewRes.count ?? 0;

  const qLower = queryFilter.toLowerCase();
  const filteredReceipts = qLower
    ? allMatchingRows.filter((row) =>
        (row.vendors?.name ?? "").toLowerCase().includes(qLower),
      )
    : allMatchingRows;

  const hasActiveFilters = Boolean(
    monthFilter || costCenterFilter || flagFilter || statusFilter || queryFilter,
  );

  return (
    <DashboardShell
      auth={auth}
      activeNav="receipts"
      pendingReviewCount={pendingReviewCount}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Daftar Nota
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Seluruh nota masuk {auth.organization.name}. Pilih nota untuk melihat
            foto asli, temuan, dan riwayat keputusan.
          </p>
        </div>
        <p className="text-xs font-medium tabular-nums text-slate-600">
          Menampilkan {filteredReceipts.length} nota
        </p>
      </div>

      <section
        aria-label="Filter daftar nota"
        className="rounded-xl border border-slate-200 bg-surface p-4 sm:p-5"
      >
        <form
          method="GET"
          action="/receipts"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label
              htmlFor="filter-q"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Cari Vendor
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="filter-q"
                name="q"
                type="search"
                defaultValue={queryFilter}
                placeholder="Nama vendor..."
                className="w-full rounded-lg border border-slate-300 bg-surface py-2 pr-3 pl-8 text-sm text-foreground placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="filter-month"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Periode (Bulan)
            </label>
            <input
              id="filter-month"
              name="month"
              type="month"
              defaultValue={monthFilter}
              className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            />
          </div>

          <div>
            <label
              htmlFor="filter-cost-center"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Trip / Vila
            </label>
            <select
              id="filter-cost-center"
              name="costCenterId"
              defaultValue={costCenterFilter}
              className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            >
              <option value="">Semua trip/vila</option>
              {costCenters.map((cc) => (
                <option key={cc.id} value={cc.id}>
                  {cc.code} · {cc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-flag"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Tingkat Risiko
            </label>
            <select
              id="filter-flag"
              name="flag"
              defaultValue={flagFilter}
              className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            >
              <option value="">Semua tingkat risiko</option>
              <option value="red">Risiko Tinggi</option>
              <option value="yellow">Perlu Cek</option>
              <option value="green">Aman</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-status"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Status
            </label>
            <select
              id="filter-status"
              name="status"
              defaultValue={statusFilter}
              className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            >
              <option value="">Semua status</option>
              {(
                Object.entries(RECEIPT_STATUS_LABELS) as Array<
                  [ReceiptStatus, string]
                >
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              <span>Terapkan</span>
            </button>
            {hasActiveFilters && (
              <Link
                href="/receipts"
                aria-label="Hapus semua filter"
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-surface p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </form>
      </section>

      <section
        aria-label="Tabel daftar nota"
        className="overflow-hidden rounded-xl border border-slate-200 bg-surface"
      >
        {filteredReceipts.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <ReceiptText
              className="mx-auto h-9 w-9 text-slate-400"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-medium text-foreground">
              {hasActiveFilters
                ? "Tidak ada nota yang cocok dengan filter."
                : "Belum ada nota masuk. Kirim foto nota pertama lewat chat."}
            </p>
            {hasActiveFilters && (
              <div className="mt-3">
                <Link
                  href="/receipts"
                  className="inline-flex items-center rounded-lg border border-slate-300 bg-surface px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Reset filter
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">No. Nota</th>
                  <th className="px-4 py-3">Trip/Vila</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Tingkat Risiko</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredReceipts.map((receipt) => {
                  const detailHref = `/receipts/${receipt.id}`;
                  return (
                    <tr
                      key={receipt.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="block focus:outline-none"
                        >
                          {receipt.doc_date
                            ? formatDateId(receipt.doc_date)
                            : "—"}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        <Link
                          href={detailHref}
                          className="text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {receipt.vendors?.name ?? "Belum terbaca"}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="block focus:outline-none"
                        >
                          {receipt.receipt_number ?? "—"}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="block focus:outline-none"
                        >
                          {receipt.cost_centers ? (
                            <span title={receipt.cost_centers.name}>
                              {receipt.cost_centers.code}
                            </span>
                          ) : (
                            "—"
                          )}
                        </Link>
                      </td>
                      <td className="px-4 py-3 capitalize text-slate-700">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="block focus:outline-none"
                        >
                          {receipt.category ?? "—"}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="inline-block focus:outline-none"
                        >
                          <FlagBadge flag={receipt.flag} />
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="inline-block focus:outline-none"
                        >
                          <StatusBadge status={receipt.status} />
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-foreground">
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          className="block focus:outline-none"
                        >
                          {receipt.total_amount !== null
                            ? formatRupiah(Number(receipt.total_amount))
                            : "—"}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}

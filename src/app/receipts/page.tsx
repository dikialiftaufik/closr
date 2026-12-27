import Link from "next/link";
import { ArrowRight, Filter, ReceiptText, Search, X } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import { PageHeader } from "@/components/layout/page-header";
import {
  RECEIPT_STATUS_LABELS,
  StatusBadge,
} from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { formatDateId, formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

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
      .in("status", ["needs_review", "failed"]),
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

  const quickChips = [
    {
      label: "Semua",
      href: "/receipts",
      active: !hasActiveFilters,
    },
    {
      label: "Risiko Tinggi",
      href: "/receipts?flag=red",
      active: flagFilter === "red" && !statusFilter,
    },
    {
      label: "Perlu Cek",
      href: "/receipts?flag=yellow",
      active: flagFilter === "yellow" && !statusFilter,
    },
    {
      label: "Menunggu Tinjauan",
      href: "/receipts?status=needs_review",
      active: statusFilter === "needs_review" && !flagFilter,
    },
    {
      label: "Perlu Klarifikasi",
      href: "/receipts?status=needs_clarification",
      active: statusFilter === "needs_clarification" && !flagFilter,
    },
  ];

  const selectClass =
    "h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none";

  return (
    <DashboardShell
      auth={auth}
      activeNav="receipts"
      pendingReviewCount={pendingReviewCount}
    >
      <PageHeader
        title="Daftar Nota"
        description={`Seluruh nota masuk ${auth.organization.name}. Pilih nota untuk melihat foto asli, temuan, dan riwayat keputusan.`}
        actions={
          <span className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium tabular-nums text-muted-foreground">
            Menampilkan {filteredReceipts.length} nota
          </span>
        }
      />

      <div className="flex flex-wrap items-center gap-2" role="navigation" aria-label="Filter cepat nota">
        {quickChips.map((chip) => (
          <Link
            key={chip.label}
            href={chip.href}
            className={cn(
              "inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              chip.active
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {chip.label}
          </Link>
        ))}
      </div>

      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            method="GET"
            action="/receipts"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-q" className="text-xs">
                Cari Vendor
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="filter-q"
                  name="q"
                  type="search"
                  defaultValue={queryFilter}
                  placeholder="Nama vendor..."
                  className="h-9 pl-8"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-month" className="text-xs">
                Periode (Bulan)
              </Label>
              <Input
                id="filter-month"
                name="month"
                type="month"
                defaultValue={monthFilter}
                className="h-9"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-cost-center" className="text-xs">
                Trip / Vila
              </Label>
              <select
                id="filter-cost-center"
                name="costCenterId"
                defaultValue={costCenterFilter}
                className={selectClass}
              >
                <option value="">Semua trip/vila</option>
                {costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.code} · {cc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-flag" className="text-xs">
                Tingkat Risiko
              </Label>
              <select
                id="filter-flag"
                name="flag"
                defaultValue={flagFilter}
                className={selectClass}
              >
                <option value="">Semua tingkat risiko</option>
                <option value="red">Risiko Tinggi</option>
                <option value="yellow">Perlu Cek</option>
                <option value="green">Aman</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="filter-status" className="text-xs">
                Status
              </Label>
              <select
                id="filter-status"
                name="status"
                defaultValue={statusFilter}
                className={selectClass}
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
              <Button type="submit" className="h-9 flex-1 gap-1.5">
                <Filter className="size-3.5" aria-hidden="true" />
                <span>Terapkan</span>
              </Button>
              {hasActiveFilters && (
                <Button
                  asChild
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0"
                >
                  <Link href="/receipts" aria-label="Hapus semua filter">
                    <X className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          {filteredReceipts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                Icon={ReceiptText}
                title={
                  hasActiveFilters
                    ? "Tidak ada nota yang cocok dengan filter."
                    : "Belum ada nota masuk."
                }
                description={
                  hasActiveFilters
                    ? "Coba ubah atau hapus sebagian filter untuk melihat daftar nota lainnya."
                    : "Kirim foto nota pertama lewat chat agar langsung terbaca dan tercatat."
                }
                action={
                  hasActiveFilters ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href="/receipts">Reset filter</Link>
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="px-4">Tanggal</TableHead>
                    <TableHead className="px-4">Vendor</TableHead>
                    <TableHead className="px-4">No. Nota</TableHead>
                    <TableHead className="px-4">Trip / Vila</TableHead>
                    <TableHead className="px-4">Kategori</TableHead>
                    <TableHead className="px-4">Tingkat Risiko</TableHead>
                    <TableHead className="px-4">Status</TableHead>
                    <TableHead className="px-4 text-right">Total</TableHead>
                    <TableHead className="px-4 text-right">
                      <span className="sr-only">Aksi</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReceipts.map((receipt) => {
                    const detailHref = `/receipts/${receipt.id}`;
                    return (
                      <TableRow key={receipt.id}>
                        <TableCell className="whitespace-nowrap px-4 text-muted-foreground">
                          {receipt.doc_date
                            ? formatDateId(receipt.doc_date)
                            : "-"}
                        </TableCell>
                        <TableCell className="px-4 font-medium">
                          <Link
                            href={detailHref}
                            className="text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {receipt.vendors?.name ?? "Belum terbaca"}
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 text-muted-foreground">
                          {receipt.receipt_number ?? "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 text-muted-foreground">
                          {receipt.cost_centers ? (
                            <span title={receipt.cost_centers.name}>
                              {receipt.cost_centers.code}
                            </span>
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell className="px-4 capitalize text-muted-foreground">
                          {receipt.category ?? "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4">
                          <FlagBadge flag={receipt.flag} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4">
                          <StatusBadge status={receipt.status} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 text-right font-medium tabular-nums text-foreground">
                          {receipt.total_amount !== null
                            ? formatRupiah(Number(receipt.total_amount))
                            : "-"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 text-right">
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-primary"
                          >
                            <Link href={detailHref}>
                              <span>Detail</span>
                              <ArrowRight
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

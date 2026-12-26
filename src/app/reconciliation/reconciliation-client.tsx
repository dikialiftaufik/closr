"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileSpreadsheet,
  GitCompareArrows,
  Link2,
  Link2Off,
  Loader2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  confirmReconciliationMatchAction,
  importBankCsvAction,
  markReceiptAsCashAction,
  removeReconciliationMatchAction,
} from "@/app/actions/m4-actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatCard } from "@/components/ui/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BankTransactionRow, MatchRow } from "@/db/types";
import {
  findReconciliationSuggestions,
  type BankCsvColumnMapping,
  type BankCsvRowError,
  type ReconciliationInvoice,
  type ReconciliationReceipt,
} from "@/domain/reconciliation";
import { formatDateId, formatRupiah } from "@/lib/format";

interface ReconciliationClientProps {
  bankTransactions: BankTransactionRow[];
  receipts: ReconciliationReceipt[];
  invoices: ReconciliationInvoice[];
  matches: MatchRow[];
}

const NO_BALANCE_COLUMN = "__none__";

function guessColumn(headers: string[], candidates: string[]): string {
  const lowerHeaders = headers.map((h) => ({
    raw: h,
    lower: h.toLowerCase().trim(),
  }));
  for (const candidate of candidates) {
    const found = lowerHeaders.find((h) => h.lower.includes(candidate));
    if (found) return found.raw;
  }
  return headers[0] ?? "";
}

export function ReconciliationClient({
  bankTransactions,
  receipts,
  invoices,
  matches,
}: ReconciliationClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string>(() =>
    bankTransactions.length === 0 ? "upload" : "suggestions",
  );
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<
    Array<Record<string, string | undefined>>
  >([]);
  const [csvFileName, setCsvFileName] = useState<string>("");
  const [mapping, setMapping] = useState<BankCsvColumnMapping>({
    dateColumn: "",
    descriptionColumn: "",
    debitColumn: "",
    creditColumn: "",
    balanceColumn: "",
  });
  const [rowErrors, setRowErrors] = useState<BankCsvRowError[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualTargets, setManualTargets] = useState<Record<string, string>>(
    {},
  );
  const [pendingUnmatch, setPendingUnmatch] = useState<{
    matchId: string;
    label: string;
  } | null>(null);
  const [pendingMarkCash, setPendingMarkCash] =
    useState<ReconciliationReceipt | null>(null);
  const [isPending, startTransition] = useTransition();

  const suggestions = useMemo(
    () =>
      findReconciliationSuggestions({
        bankTransactions: bankTransactions.map((t) => ({
          id: t.id,
          txnDate: t.txn_date,
          description: t.description,
          debit: t.debit,
          credit: t.credit,
        })),
        receipts,
        invoices,
        existingMatches: matches.map((m) => ({
          bankTransactionId: m.bank_transaction_id,
          receiptId: m.receipt_id,
          invoiceId: m.invoice_id,
        })),
      }),
    [bankTransactions, receipts, invoices, matches],
  );

  const txnById = useMemo(
    () => new Map(bankTransactions.map((t) => [t.id, t])),
    [bankTransactions],
  );
  const receiptById = useMemo(
    () => new Map(receipts.map((r) => [r.id, r])),
    [receipts],
  );
  const invoiceById = useMemo(
    () => new Map(invoices.map((i) => [i.id, i])),
    [invoices],
  );

  const matchedReceiptIds = useMemo(
    () => new Set(matches.map((m) => m.receipt_id).filter(Boolean)),
    [matches],
  );
  const matchedInvoiceIds = useMemo(
    () => new Set(matches.map((m) => m.invoice_id).filter(Boolean)),
    [matches],
  );

  const unmatchedNonCashReceipts = useMemo(
    () =>
      receipts.filter(
        (r) =>
          (r.status === "auto_recorded" || r.status === "approved") &&
          r.paymentMethod !== "cash" &&
          !matchedReceiptIds.has(r.id),
      ),
    [receipts, matchedReceiptIds],
  );

  const unmatchedApprovedInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          (i.status === "approved" || i.status === "sent") &&
          !matchedInvoiceIds.has(i.id),
      ),
    [invoices, matchedInvoiceIds],
  );

  const totalSuggestionsCount =
    suggestions.singleSuggestions.length + suggestions.ambiguousGroups.length;

  function handleFileSelect(file: File | null) {
    setErrorMsg(null);
    setRowErrors([]);
    if (!file) {
      setCsvHeaders([]);
      setCsvRawRows([]);
      setCsvFileName("");
      return;
    }

    setCsvFileName(file.name);
    Papa.parse<Record<string, string | undefined>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const headers = results.meta.fields ?? [];
        if (headers.length === 0 || results.data.length === 0) {
          const msg = "File CSV kosong atau tidak memiliki header kolom.";
          setErrorMsg(msg);
          toast.error(msg);
          setCsvHeaders([]);
          setCsvRawRows([]);
          return;
        }
        setCsvHeaders(headers);
        setCsvRawRows(results.data);
        setMapping({
          dateColumn: guessColumn(headers, ["tanggal", "tgl", "date"]),
          descriptionColumn: guessColumn(headers, [
            "keterangan",
            "uraian",
            "desc",
            "memo",
          ]),
          debitColumn: guessColumn(headers, ["debit", "keluar", "db"]),
          creditColumn: guessColumn(headers, [
            "kredit",
            "credit",
            "masuk",
            "cr",
          ]),
          balanceColumn: guessColumn(headers, ["saldo", "balance"]) || "",
        });
      },
      error: (err) => {
        const msg = `Gagal membaca file CSV: ${err.message}`;
        setErrorMsg(msg);
        toast.error(msg);
      },
    });
  }

  function handleImportCsv(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setRowErrors([]);

    if (csvRawRows.length === 0) {
      setErrorMsg("Pilih file CSV mutasi terlebih dahulu.");
      return;
    }

    startTransition(async () => {
      const res = await importBankCsvAction({
        rawRows: csvRawRows,
        mapping: {
          ...mapping,
          balanceColumn: mapping.balanceColumn || null,
        },
        batchName: csvFileName || "mutasi",
      });

      if (!res.ok) {
        const msg = res.error ?? "Gagal mengimpor mutasi CSV.";
        setErrorMsg(msg);
        setRowErrors(res.rowErrors ?? []);
        toast.error(msg);
        return;
      }

      setCsvHeaders([]);
      setCsvRawRows([]);
      setCsvFileName("");
      toast.success(
        `Berhasil mengimpor ${res.data?.importedCount ?? 0} baris mutasi bank.`,
      );
      setActiveTab("suggestions");
      router.refresh();
    });
  }

  function handleConfirmMatch(params: {
    bankTransactionId: string;
    receiptId: string | null;
    invoiceId: string | null;
  }) {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await confirmReconciliationMatchAction(params);
      if (!res.ok) {
        const msg = res.error ?? "Gagal mengonfirmasi pasangan.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      setManualTargets((prev) => {
        const next = { ...prev };
        delete next[params.bankTransactionId];
        return next;
      });
      toast.success("Pasangan rekonsiliasi berhasil dikonfirmasi.");
      router.refresh();
    });
  }

  function confirmUnmatch() {
    if (!pendingUnmatch) return;
    const { matchId } = pendingUnmatch;
    setErrorMsg(null);

    startTransition(async () => {
      const res = await removeReconciliationMatchAction({ matchId });
      if (!res.ok) {
        const msg = res.error ?? "Gagal melepas pasangan rekonsiliasi.";
        setErrorMsg(msg);
        toast.error(msg);
        setPendingUnmatch(null);
        return;
      }
      setPendingUnmatch(null);
      toast.success("Pasangan rekonsiliasi dilepas.");
      router.refresh();
    });
  }

  function confirmMarkCash() {
    if (!pendingMarkCash) return;
    const receiptId = pendingMarkCash.id;
    setErrorMsg(null);

    startTransition(async () => {
      const res = await markReceiptAsCashAction({ receiptId });
      if (!res.ok) {
        const msg = res.error ?? "Gagal menandai nota sebagai tunai.";
        setErrorMsg(msg);
        toast.error(msg);
        setPendingMarkCash(null);
        return;
      }
      setPendingMarkCash(null);
      toast.success("Nota ditandai sebagai pembayaran tunai.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <section
        aria-label="Ringkasan rekonsiliasi"
        className="grid gap-4 sm:grid-cols-3"
      >
        <StatCard
          label="Saran Pasangan"
          value={totalSuggestionsCount}
          helper={`${suggestions.singleSuggestions.length} pasti · ${suggestions.ambiguousGroups.length} perlu pilih manual`}
          Icon={GitCompareArrows}
          tone={totalSuggestionsCount > 0 ? "primary" : "default"}
        />
        <StatCard
          label="Mutasi Tanpa Pasangan"
          value={suggestions.unmatchedBankTxnIds.length}
          helper={`${unmatchedNonCashReceipts.length} nota belum dicocokkan`}
          Icon={AlertCircle}
          tone={
            suggestions.unmatchedBankTxnIds.length > 0 ? "warning" : "default"
          }
        />
        <StatCard
          label="Sudah Cocok"
          value={matches.length}
          helper="Pasangan mutasi terkonfirmasi"
          Icon={Link2}
          tone="success"
        />
      </section>

      {errorMsg && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertDescription className="flex flex-col gap-2">
            <span className="font-medium">{errorMsg}</span>
            {rowErrors.length > 0 && (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-xs">
                {rowErrors.slice(0, 10).map((err, idx) => (
                  <li key={`${err.rowNumber}-${err.column}-${idx}`}>
                    Baris {err.rowNumber}, kolom{" "}
                    <strong>{err.column}</strong>: {err.message}
                  </li>
                ))}
                {rowErrors.length > 10 && (
                  <li>
                    …dan {rowErrors.length - 10} baris bermasalah lainnya.
                  </li>
                )}
              </ul>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-5">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 sm:w-fit">
          <TabsTrigger value="suggestions" className="flex-none px-3 py-1.5">
            <span>Saran Pasangan</span>
            <Badge
              variant="secondary"
              className="ml-1 rounded-full px-1.5 py-0 text-[11px] tabular-nums"
            >
              {totalSuggestionsCount}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="unmatched" className="flex-none px-3 py-1.5">
            <span>Mutasi Bank</span>
            <Badge
              variant="secondary"
              className="ml-1 rounded-full px-1.5 py-0 text-[11px] tabular-nums"
            >
              {suggestions.unmatchedBankTxnIds.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="matched" className="flex-none px-3 py-1.5">
            <span>Sudah Cocok</span>
            <Badge
              variant="secondary"
              className="ml-1 rounded-full px-1.5 py-0 text-[11px] tabular-nums"
            >
              {matches.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="upload" className="flex-none px-3 py-1.5">
            <Upload className="size-3.5" aria-hidden="true" />
            <span>Unggah CSV</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Saran Pasangan */}
        <TabsContent value="suggestions" className="flex flex-col gap-5">
          {bankTransactions.length === 0 ? (
            <EmptyState
              Icon={FileSpreadsheet}
              title="Unggah mutasi CSV untuk mulai."
              description="Impor file mutasi rekening agar sistem dapat mencocokkan transaksi bank dengan nota dan invoice secara otomatis."
              action={
                <Button type="button" onClick={() => setActiveTab("upload")}>
                  <Upload className="size-4" aria-hidden="true" />
                  <span>Unggah CSV</span>
                </Button>
              }
            />
          ) : totalSuggestionsCount === 0 ? (
            <EmptyState
              Icon={CheckCircle2}
              title="Tidak ada saran pasangan baru"
              description="Periksa tab Mutasi Bank untuk memasangkan transaksi secara manual atau lihat riwayat pada tab Sudah Cocok."
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveTab("unmatched")}
                >
                  <span>Lihat Mutasi Bank</span>
                </Button>
              }
            />
          ) : (
            <>
              {suggestions.singleSuggestions.length > 0 && (
                <Card>
                  <CardHeader className="border-b border-border pb-4">
                    <CardTitle className="text-base">
                      Saran Pasangan (±3 Hari)
                    </CardTitle>
                    <CardDescription>
                      Sistem menemukan satu kandidat dengan nominal persis sama.
                      Periksa lalu konfirmasi.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 pt-1">
                    {suggestions.singleSuggestions.map((item) => {
                      const txn = txnById.get(item.bankTransactionId);
                      if (!txn) return null;
                      return (
                        <div
                          key={`${item.bankTransactionId}-${item.targetId}`}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center"
                        >
                          <div className="flex flex-col gap-1 text-sm">
                            <p className="font-medium text-foreground">
                              Mutasi: {txn.description} (
                              {formatDateId(txn.txn_date)})
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Cocok dengan{" "}
                              <strong className="text-foreground">
                                {item.targetType === "receipt"
                                  ? "Nota"
                                  : "Invoice"}
                                : {item.label}
                              </strong>
                              {item.sublabel ? ` (${item.sublabel})` : ""} ·{" "}
                              {formatDateId(item.targetDate)} (selisih{" "}
                              {item.dayDiff} hari)
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-3 sm:justify-end">
                            <span className="text-right font-semibold tabular-nums text-foreground">
                              {formatRupiah(item.amount)}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isPending}
                              onClick={() =>
                                handleConfirmMatch({
                                  bankTransactionId: item.bankTransactionId,
                                  receiptId:
                                    item.targetType === "receipt"
                                      ? item.targetId
                                      : null,
                                  invoiceId:
                                    item.targetType === "invoice"
                                      ? item.targetId
                                      : null,
                                })
                              }
                              className="bg-success text-white hover:bg-success/90"
                            >
                              <CheckCircle2
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span>Konfirmasi Pasangan</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              {suggestions.ambiguousGroups.length > 0 && (
                <Card className="border-amber-200 bg-warning-bg/30">
                  <CardHeader className="border-b border-amber-200/70 pb-4">
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className="size-4 text-warning"
                        aria-hidden="true"
                      />
                      <CardTitle className="text-base">
                        Kandidat Ganda — Perlu Pilihan Manual
                      </CardTitle>
                    </div>
                    <CardDescription>
                      Ada lebih dari satu kandidat dengan nominal sama. Sistem
                      tidak memilih sendiri; silakan pilih pasangan yang benar.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4 pt-1">
                    {suggestions.ambiguousGroups.map((group) => {
                      const txn = txnById.get(group.bankTransactionId);
                      if (!txn) return null;
                      return (
                        <div
                          key={group.bankTransactionId}
                          className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-card p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                            <div className="flex flex-col gap-0.5">
                              <p className="text-sm font-semibold text-foreground">
                                {txn.description}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {formatDateId(txn.txn_date)} · {group.reason}
                              </p>
                            </div>
                            <span className="text-right text-sm font-semibold tabular-nums text-foreground">
                              {formatRupiah(
                                txn.debit > 0 ? txn.debit : txn.credit,
                              )}
                            </span>
                          </div>

                          <div className="flex flex-col gap-2">
                            {group.candidates.map((c) => (
                              <div
                                key={`${group.bankTransactionId}-${c.targetId}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                              >
                                <div>
                                  <span className="font-medium text-foreground">
                                    {c.targetType === "receipt"
                                      ? "Nota"
                                      : "Invoice"}
                                    : {c.label}
                                  </span>
                                  {c.sublabel && (
                                    <span className="text-muted-foreground">
                                      {" "}
                                      ({c.sublabel})
                                    </span>
                                  )}
                                  <span className="text-muted-foreground">
                                    {" "}
                                    · {formatDateId(c.targetDate)} (selisih{" "}
                                    {c.dayDiff} hari)
                                  </span>
                                </div>
                                <Button
                                  type="button"
                                  size="xs"
                                  disabled={isPending}
                                  onClick={() =>
                                    handleConfirmMatch({
                                      bankTransactionId:
                                        group.bankTransactionId,
                                      receiptId:
                                        c.targetType === "receipt"
                                          ? c.targetId
                                          : null,
                                      invoiceId:
                                        c.targetType === "invoice"
                                          ? c.targetId
                                          : null,
                                    })
                                  }
                                >
                                  <Link2 className="size-3" aria-hidden="true" />
                                  <span>Pilih Pasangan Ini</span>
                                </Button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </TabsContent>

        {/* Tab 2: Mutasi Bank (Tanpa Pasangan + Nota Belum Direkonsiliasi) */}
        <TabsContent value="unmatched" className="flex flex-col gap-5">
          {suggestions.unmatchedBankTxnIds.length === 0 ? (
            <EmptyState
              Icon={CheckCircle2}
              title={
                bankTransactions.length === 0
                  ? "Belum ada mutasi bank"
                  : "Semua mutasi bank sudah cocok"
              }
              description={
                bankTransactions.length === 0
                  ? "Unggah mutasi CSV untuk mulai mencocokkan transaksi rekening."
                  : "Tidak ada mutasi bank yang tersisa tanpa pasangan."
              }
              action={
                bankTransactions.length === 0 ? (
                  <Button type="button" onClick={() => setActiveTab("upload")}>
                    <Upload className="size-4" aria-hidden="true" />
                    <span>Unggah CSV</span>
                  </Button>
                ) : null
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-base">
                  Mutasi Bank Tanpa Pasangan
                </CardTitle>
                <CardDescription>
                  Pasangkan transaksi mutasi bank secara manual dengan nota
                  atau invoice yang tersedia.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {suggestions.unmatchedBankTxnIds.map((txnId) => {
                  const txn = txnById.get(txnId);
                  if (!txn) return null;
                  const isDebit = txn.debit > 0;
                  const selectedTarget = manualTargets[txn.id] ?? "";
                  return (
                    <div
                      key={txn.id}
                      className="flex flex-col justify-between gap-3 px-5 py-4 lg:flex-row lg:items-center"
                    >
                      <div className="flex flex-col gap-0.5 text-sm">
                        <p className="font-medium text-foreground">
                          {txn.description}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateId(txn.txn_date)} ·{" "}
                          <span className="font-medium tabular-nums text-foreground">
                            {isDebit
                              ? `Debit ${formatRupiah(txn.debit)}`
                              : `Kredit ${formatRupiah(txn.credit)}`}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={selectedTarget || NO_BALANCE_COLUMN}
                          onValueChange={(val) =>
                            setManualTargets((prev) => ({
                              ...prev,
                              [txn.id]: val === NO_BALANCE_COLUMN ? "" : val,
                            }))
                          }
                          disabled={isPending}
                        >
                          <SelectTrigger
                            size="sm"
                            aria-label={`Pilih pasangan untuk ${txn.description}`}
                            className="w-full sm:w-72"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={NO_BALANCE_COLUMN}>
                              {isDebit
                                ? "-- Pilih nota secara manual --"
                                : "-- Pilih invoice secara manual --"}
                            </SelectItem>
                            {isDebit
                              ? unmatchedNonCashReceipts.map((r) => (
                                  <SelectItem key={r.id} value={r.id}>
                                    {r.vendorName ?? "Nota"} ·{" "}
                                    {formatRupiah(r.totalAmount ?? 0)} (
                                    {r.docDate ? formatDateId(r.docDate) : "-"})
                                  </SelectItem>
                                ))
                              : unmatchedApprovedInvoices.map((i) => (
                                  <SelectItem key={i.id} value={i.id}>
                                    {i.clientName} · {formatRupiah(i.amount)} (
                                    {formatDateId(i.issuedDate)})
                                  </SelectItem>
                                ))}
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isPending || !selectedTarget}
                          onClick={() =>
                            handleConfirmMatch({
                              bankTransactionId: txn.id,
                              receiptId: isDebit ? selectedTarget : null,
                              invoiceId: isDebit ? null : selectedTarget,
                            })
                          }
                        >
                          <Link2 className="size-3.5" aria-hidden="true" />
                          <span>Pasangkan</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {unmatchedNonCashReceipts.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-base">
                  Nota Tercatat Belum Direkonsiliasi (
                  {unmatchedNonCashReceipts.length})
                </CardTitle>
                <CardDescription>
                  Jika nota dibayar tunai dan tidak muncul di mutasi bank,
                  tandai sebagai tunai.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {unmatchedNonCashReceipts.slice(0, 15).map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm"
                  >
                    <div className="flex flex-col gap-0.5">
                      <p className="font-medium text-foreground">
                        {r.vendorName ?? "Vendor tidak diketahui"}
                        {r.costCenterCode ? ` · ${r.costCenterCode}` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {r.docDate ? formatDateId(r.docDate) : "Tanggal kosong"}{" "}
                        ·{" "}
                        <span className="font-medium tabular-nums text-foreground">
                          {formatRupiah(r.totalAmount ?? 0)}
                        </span>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setPendingMarkCash(r)}
                    >
                      <Banknote className="size-3.5" aria-hidden="true" />
                      <span>Tandai Tunai</span>
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 3: Sudah Cocok */}
        <TabsContent value="matched" className="flex flex-col gap-5">
          {matches.length === 0 ? (
            <EmptyState
              Icon={Link2}
              title="Belum ada pasangan terkonfirmasi"
              description="Konfirmasi saran pasangan atau pasangkan mutasi bank secara manual agar tercatat di sini."
            />
          ) : (
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border pb-4">
                <CardTitle className="text-base">
                  Pasangan Terkonfirmasi
                </CardTitle>
                <CardDescription>
                  Daftar mutasi bank yang sudah dicocokkan dengan nota atau
                  invoice.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="px-5">Tanggal</TableHead>
                        <TableHead className="px-5">Mutasi Bank</TableHead>
                        <TableHead className="px-5">Pasangan</TableHead>
                        <TableHead className="px-5 text-right">
                          Nominal
                        </TableHead>
                        <TableHead className="px-5 text-right">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {matches.map((m) => {
                        const txn = txnById.get(m.bank_transaction_id);
                        const r = m.receipt_id
                          ? receiptById.get(m.receipt_id)
                          : null;
                        const inv = m.invoice_id
                          ? invoiceById.get(m.invoice_id)
                          : null;
                        const targetLabel = r
                          ? `Nota: ${r.vendorName ?? "Vendor"}`
                          : inv
                            ? `Invoice: ${inv.clientName}`
                            : "Item";
                        const amount = txn
                          ? txn.debit > 0
                            ? txn.debit
                            : txn.credit
                          : 0;

                        return (
                          <TableRow key={m.id}>
                            <TableCell className="px-5 text-muted-foreground">
                              {txn ? formatDateId(txn.txn_date) : "-"}
                            </TableCell>
                            <TableCell className="whitespace-normal px-5 font-medium text-foreground">
                              {txn?.description ?? "Mutasi bank"}
                            </TableCell>
                            <TableCell className="whitespace-normal px-5 text-muted-foreground">
                              {targetLabel}
                            </TableCell>
                            <TableCell className="px-5 text-right font-medium tabular-nums text-foreground">
                              {formatRupiah(amount)}
                            </TableCell>
                            <TableCell className="px-5 text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isPending}
                                onClick={() =>
                                  setPendingUnmatch({
                                    matchId: m.id,
                                    label: `${txn?.description ?? "Mutasi bank"} ↔ ${targetLabel}`,
                                  })
                                }
                                className="text-destructive hover:bg-danger-bg hover:text-destructive"
                              >
                                <Link2Off
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Lepas Pasangan</span>
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 4: Unggah CSV */}
        <TabsContent value="upload" className="flex flex-col gap-5">
          <Card>
            <CardHeader className="border-b border-border pb-4">
              <CardTitle className="text-base">
                Unggah Mutasi Rekening (CSV)
              </CardTitle>
              <CardDescription>
                Impor file CSV mutasi bank, lalu petakan kolom Tanggal,
                Keterangan, Debit, dan Kredit.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-1">
              <form
                onSubmit={handleImportCsv}
                className="flex flex-col gap-5"
              >
                <FileDropzone
                  id="csv-upload"
                  accept=".csv,text/csv"
                  label="Seret & lepas file CSV mutasi rekening di sini"
                  helperText="Mendukung format .csv dengan baris header di paling atas"
                  selectedFileName={csvFileName || null}
                  disabled={isPending}
                  onFileSelect={handleFileSelect}
                />

                {csvHeaders.length > 0 && (
                  <>
                    <div className="flex flex-col gap-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Pemetaan Kolom CSV
                      </p>
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="map-date">Kolom Tanggal</Label>
                          <Select
                            value={mapping.dateColumn}
                            onValueChange={(val) =>
                              setMapping((m) => ({ ...m, dateColumn: val }))
                            }
                            disabled={isPending}
                          >
                            <SelectTrigger id="map-date" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {csvHeaders.map((h) => (
                                <SelectItem key={h} value={h}>
                                  {h}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="map-desc">Kolom Keterangan</Label>
                          <Select
                            value={mapping.descriptionColumn}
                            onValueChange={(val) =>
                              setMapping((m) => ({
                                ...m,
                                descriptionColumn: val,
                              }))
                            }
                            disabled={isPending}
                          >
                            <SelectTrigger id="map-desc" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {csvHeaders.map((h) => (
                                <SelectItem key={h} value={h}>
                                  {h}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="map-debit">
                            Kolom Debit (Keluar)
                          </Label>
                          <Select
                            value={mapping.debitColumn}
                            onValueChange={(val) =>
                              setMapping((m) => ({ ...m, debitColumn: val }))
                            }
                            disabled={isPending}
                          >
                            <SelectTrigger id="map-debit" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {csvHeaders.map((h) => (
                                <SelectItem key={h} value={h}>
                                  {h}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="map-credit">
                            Kolom Kredit (Masuk)
                          </Label>
                          <Select
                            value={mapping.creditColumn}
                            onValueChange={(val) =>
                              setMapping((m) => ({ ...m, creditColumn: val }))
                            }
                            disabled={isPending}
                          >
                            <SelectTrigger id="map-credit" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {csvHeaders.map((h) => (
                                <SelectItem key={h} value={h}>
                                  {h}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="map-balance">
                            Kolom Saldo (Opsional)
                          </Label>
                          <Select
                            value={mapping.balanceColumn || NO_BALANCE_COLUMN}
                            onValueChange={(val) =>
                              setMapping((m) => ({
                                ...m,
                                balanceColumn:
                                  val === NO_BALANCE_COLUMN ? "" : val,
                              }))
                            }
                            disabled={isPending}
                          >
                            <SelectTrigger id="map-balance" className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NO_BALANCE_COLUMN}>
                                (Tidak ada)
                              </SelectItem>
                              {csvHeaders.map((h) => (
                                <SelectItem key={h} value={h}>
                                  {h}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-4">
                      <p className="text-xs font-medium text-foreground">
                        Pratinjau ({csvRawRows.length} baris ditemukan,
                        menampilkan maksimal 3 baris pertama):
                      </p>
                      <div className="overflow-hidden rounded-lg border border-border bg-card">
                        <Table>
                          <TableHeader>
                            <TableRow className="bg-muted/40 hover:bg-muted/40">
                              <TableHead className="px-3">Tanggal</TableHead>
                              <TableHead className="px-3">Keterangan</TableHead>
                              <TableHead className="px-3 text-right">
                                Debit
                              </TableHead>
                              <TableHead className="px-3 text-right">
                                Kredit
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {csvRawRows.slice(0, 3).map((r, i) => (
                              <TableRow key={i}>
                                <TableCell className="px-3 text-xs">
                                  {r[mapping.dateColumn]}
                                </TableCell>
                                <TableCell className="whitespace-normal px-3 text-xs">
                                  {r[mapping.descriptionColumn]}
                                </TableCell>
                                <TableCell className="px-3 text-right text-xs tabular-nums">
                                  {r[mapping.debitColumn]}
                                </TableCell>
                                <TableCell className="px-3 text-right text-xs tabular-nums">
                                  {r[mapping.creditColumn]}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button type="submit" disabled={isPending}>
                        {isPending ? (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Upload className="size-4" aria-hidden="true" />
                        )}
                        <span>
                          {isPending ? "Mengimpor…" : "Impor Mutasi CSV"}
                        </span>
                      </Button>
                    </div>
                  </>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog Konfirmasi Lepas Pasangan (Destructive) */}
      <ConfirmDialog
        open={pendingUnmatch !== null}
        onOpenChange={(open) => {
          if (!open) setPendingUnmatch(null);
        }}
        title="Lepas Pasangan Rekonsiliasi?"
        description={
          pendingUnmatch
            ? `Pasangan "${pendingUnmatch.label}" akan dilepas dan kedua data kembali ke daftar belum cocok.`
            : ""
        }
        confirmLabel="Ya, Lepas Pasangan"
        variant="destructive"
        isPending={isPending}
        onConfirm={confirmUnmatch}
      />

      {/* Dialog Konfirmasi Tandai Tunai */}
      <ConfirmDialog
        open={pendingMarkCash !== null}
        onOpenChange={(open) => {
          if (!open) setPendingMarkCash(null);
        }}
        title="Tandai Nota sebagai Tunai?"
        description={
          pendingMarkCash
            ? `Nota ${pendingMarkCash.vendorName ?? "Vendor tidak diketahui"} sebesar ${formatRupiah(pendingMarkCash.totalAmount ?? 0)} akan ditandai dibayar tunai dan dikeluarkan dari daftar rekonsiliasi bank.`
            : ""
        }
        confirmLabel="Ya, Tandai Tunai"
        isPending={isPending}
        onConfirm={confirmMarkCash}
      />
    </div>
  );
}

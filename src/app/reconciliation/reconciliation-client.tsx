"use client";

import { useMemo, useState, useTransition } from "react";
import Papa from "papaparse";
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Link2,
  Link2Off,
  Upload,
} from "lucide-react";
import {
  confirmReconciliationMatchAction,
  importBankCsvAction,
  markReceiptAsCashAction,
  removeReconciliationMatchAction,
} from "@/app/actions/m4-actions";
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

function guessColumn(headers: string[], candidates: string[]): string {
  const lowerHeaders = headers.map((h) => ({ raw: h, lower: h.toLowerCase().trim() }));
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
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<Array<Record<string, string | undefined>>>([]);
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
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [manualTargets, setManualTargets] = useState<Record<string, string>>({});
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

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setErrorMsg(null);
    setSuccessMsg(null);
    setRowErrors([]);
    if (!file) return;

    setCsvFileName(file.name);
    Papa.parse<Record<string, string | undefined>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const headers = results.meta.fields ?? [];
        if (headers.length === 0 || results.data.length === 0) {
          setErrorMsg("File CSV kosong atau tidak memiliki header kolom.");
          setCsvHeaders([]);
          setCsvRawRows([]);
          return;
        }
        setCsvHeaders(headers);
        setCsvRawRows(results.data);
        setMapping({
          dateColumn: guessColumn(headers, ["tanggal", "tgl", "date"]),
          descriptionColumn: guessColumn(headers, ["keterangan", "uraian", "desc", "memo"]),
          debitColumn: guessColumn(headers, ["debit", "keluar", "db"]),
          creditColumn: guessColumn(headers, ["kredit", "credit", "masuk", "cr"]),
          balanceColumn: guessColumn(headers, ["saldo", "balance"]) || "",
        });
      },
      error: (err) => {
        setErrorMsg(`Gagal membaca file CSV: ${err.message}`);
      },
    });
  }

  function handleImportCsv(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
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
        setErrorMsg(res.error ?? "Gagal mengimpor mutasi CSV.");
        setRowErrors(res.rowErrors ?? []);
        return;
      }

      setCsvHeaders([]);
      setCsvRawRows([]);
      setCsvFileName("");
      setSuccessMsg(
        `Berhasil mengimpor ${res.data?.importedCount ?? 0} baris mutasi bank.`,
      );
    });
  }

  function handleConfirmMatch(params: {
    bankTransactionId: string;
    receiptId: string | null;
    invoiceId: string | null;
  }) {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await confirmReconciliationMatchAction(params);
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal mengonfirmasi pasangan.");
        return;
      }
      setSuccessMsg("Pasangan rekonsiliasi berhasil dikonfirmasi.");
    });
  }

  function handleUnmatch(matchId: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await removeReconciliationMatchAction({ matchId });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal membatalkan pasangan.");
        return;
      }
      setSuccessMsg("Pasangan rekonsiliasi dibatalkan.");
    });
  }

  function handleMarkCash(receiptId: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await markReceiptAsCashAction({ receiptId });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal menandai nota sebagai tunai.");
        return;
      }
      setSuccessMsg("Nota ditandai sebagai pembayaran tunai.");
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">Saran 1-ke-1</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-primary">
            {suggestions.singleSuggestions.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">Perlu Pilih Manual</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-warning">
            {suggestions.ambiguousGroups.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">Mutasi Belum Cocok</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {suggestions.unmatchedBankTxnIds.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">Sudah Cocok</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-success">
            {matches.length}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger"
        >
          <p className="font-medium">{errorMsg}</p>
          {rowErrors.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {rowErrors.slice(0, 10).map((err, idx) => (
                <li key={`${err.rowNumber}-${err.column}-${idx}`}>
                  Baris {err.rowNumber}, kolom <strong>{err.column}</strong>:{" "}
                  {err.message}
                </li>
              ))}
              {rowErrors.length > 10 && (
                <li>...dan {rowErrors.length - 10} baris bermasalah lainnya.</li>
              )}
            </ul>
          )}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-success"
        >
          {successMsg}
        </div>
      )}

      {/* Unggah & Pemetaan Kolom CSV */}
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <h2 className="text-base font-semibold text-foreground">
          Unggah Mutasi Rekening (CSV)
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Impor file CSV mutasi bank, lalu petakan kolom Tanggal, Keterangan, Debit, dan Kredit.
        </p>

        <form onSubmit={handleImportCsv} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="csv-upload"
              className="block text-xs font-medium text-slate-700"
            >
              File Mutasi CSV
            </label>
            <input
              id="csv-upload"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="mt-1 block w-full max-w-md rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-xs file:font-medium file:text-slate-700"
            />
          </div>

          {csvHeaders.length > 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label
                    htmlFor="map-date"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Kolom Tanggal
                  </label>
                  <select
                    id="map-date"
                    value={mapping.dateColumn}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, dateColumn: e.target.value }))
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="map-desc"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Kolom Keterangan
                  </label>
                  <select
                    id="map-desc"
                    value={mapping.descriptionColumn}
                    onChange={(e) =>
                      setMapping((m) => ({
                        ...m,
                        descriptionColumn: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="map-debit"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Kolom Debit (Keluar)
                  </label>
                  <select
                    id="map-debit"
                    value={mapping.debitColumn}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, debitColumn: e.target.value }))
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="map-credit"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Kolom Kredit (Masuk)
                  </label>
                  <select
                    id="map-credit"
                    value={mapping.creditColumn}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, creditColumn: e.target.value }))
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="map-balance"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Kolom Saldo (Opsional)
                  </label>
                  <select
                    id="map-balance"
                    value={mapping.balanceColumn ?? ""}
                    onChange={(e) =>
                      setMapping((m) => ({ ...m, balanceColumn: e.target.value }))
                    }
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">(Tidak ada)</option>
                    {csvHeaders.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-700">
                  Pratinjau ({csvRawRows.length} baris ditemukan, menampilkan maksimal 3 baris pertama):
                </p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600">
                        <th className="py-1 pr-3">Tanggal</th>
                        <th className="py-1 pr-3">Keterangan</th>
                        <th className="py-1 pr-3">Debit</th>
                        <th className="py-1">Kredit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {csvRawRows.slice(0, 3).map((r, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          <td className="py-1 pr-3">{r[mapping.dateColumn]}</td>
                          <td className="py-1 pr-3">{r[mapping.descriptionColumn]}</td>
                          <td className="py-1 pr-3">{r[mapping.debitColumn]}</td>
                          <td className="py-1">{r[mapping.creditColumn]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 disabled:opacity-60"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{isPending ? "Mengimpor..." : "Impor Mutasi CSV"}</span>
              </button>
            </>
          )}
        </form>
      </section>

      {bankTransactions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-surface px-5 py-10 text-center text-sm text-slate-600">
          Unggah mutasi CSV untuk mulai mencocokkan transaksi bank dengan nota dan invoice.
        </div>
      ) : (
        <>
          {/* Saran Pasangan Otomatis (T-18) */}
          {suggestions.singleSuggestions.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-surface p-5">
              <h2 className="text-base font-semibold text-foreground">
                Saran Pasangan (±3 Hari)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Sistem menemukan satu kandidat dengan nominal persis sama. Periksa lalu konfirmasi.
              </p>

              <div className="mt-4 space-y-3">
                {suggestions.singleSuggestions.map((item) => {
                  const txn = txnById.get(item.bankTransactionId);
                  if (!txn) return null;
                  return (
                    <div
                      key={`${item.bankTransactionId}-${item.targetId}`}
                      className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1 text-sm">
                        <p className="font-medium text-foreground">
                          Mutasi: {txn.description} ({formatDateId(txn.txn_date)})
                        </p>
                        <p className="text-xs text-slate-600">
                          Cocok dengan{" "}
                          <strong>
                            {item.targetType === "receipt" ? "Nota" : "Invoice"}:{" "}
                            {item.label}
                          </strong>
                          {item.sublabel ? ` (${item.sublabel})` : ""} ·{" "}
                          {formatDateId(item.targetDate)} (selisih {item.dayDiff} hari)
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatRupiah(item.amount)}
                        </span>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            handleConfirmMatch({
                              bankTransactionId: item.bankTransactionId,
                              receiptId:
                                item.targetType === "receipt" ? item.targetId : null,
                              invoiceId:
                                item.targetType === "invoice" ? item.targetId : null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-md bg-success px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-success/90 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Konfirmasi Pasangan</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Kandidat Ambigu (T-19) */}
          {suggestions.ambiguousGroups.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                <h2 className="text-base font-semibold text-foreground">
                  Kandidat Ganda — Perlu Pilihan Manual
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Ada lebih dari satu kandidat dengan nominal sama. Sistem tidak memilih sendiri; silakan pilih pasangan yang benar.
              </p>

              <div className="mt-4 space-y-4">
                {suggestions.ambiguousGroups.map((group) => {
                  const txn = txnById.get(group.bankTransactionId);
                  if (!txn) return null;
                  return (
                    <div
                      key={group.bankTransactionId}
                      className="rounded-lg border border-amber-200 bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {txn.description}
                          </p>
                          <p className="text-xs text-slate-600">
                            {formatDateId(txn.txn_date)} · {group.reason}
                          </p>
                        </div>
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {formatRupiah(txn.debit > 0 ? txn.debit : txn.credit)}
                        </span>
                      </div>

                      <div className="mt-3 space-y-2">
                        {group.candidates.map((c) => (
                          <div
                            key={`${group.bankTransactionId}-${c.targetId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs"
                          >
                            <div>
                              <span className="font-medium text-foreground">
                                {c.targetType === "receipt" ? "Nota" : "Invoice"}:{" "}
                                {c.label}
                              </span>
                              {c.sublabel && (
                                <span className="text-slate-600">
                                  {" "}
                                  ({c.sublabel})
                                </span>
                              )}
                              <span className="text-slate-500">
                                {" "}
                                · {formatDateId(c.targetDate)} (selisih {c.dayDiff} hari)
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                handleConfirmMatch({
                                  bankTransactionId: group.bankTransactionId,
                                  receiptId:
                                    c.targetType === "receipt" ? c.targetId : null,
                                  invoiceId:
                                    c.targetType === "invoice" ? c.targetId : null,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 font-medium text-white hover:bg-primary/90 disabled:opacity-60"
                            >
                              <Link2 className="h-3 w-3" aria-hidden="true" />
                              <span>Pilih Pasangan Ini</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Mutasi Belum Cocok (Pasangkan Manual) */}
          {suggestions.unmatchedBankTxnIds.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h2 className="text-base font-semibold text-foreground">
                  Mutasi Bank Tanpa Pasangan
                </h2>
              </div>
              <div className="divide-y divide-slate-100">
                {suggestions.unmatchedBankTxnIds.map((txnId) => {
                  const txn = txnById.get(txnId);
                  if (!txn) return null;
                  const isDebit = txn.debit > 0;
                  const selectedTarget = manualTargets[txn.id] ?? "";
                  return (
                    <div
                      key={txn.id}
                      className="flex flex-col justify-between gap-3 px-5 py-3.5 lg:flex-row lg:items-center"
                    >
                      <div className="text-sm">
                        <p className="font-medium text-foreground">
                          {txn.description}
                        </p>
                        <p className="text-xs text-slate-600">
                          {formatDateId(txn.txn_date)} ·{" "}
                          {isDebit
                            ? `Debit ${formatRupiah(txn.debit)}`
                            : `Kredit ${formatRupiah(txn.credit)}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Pilih pasangan untuk ${txn.description}`}
                          value={selectedTarget}
                          onChange={(e) =>
                            setManualTargets((prev) => ({
                              ...prev,
                              [txn.id]: e.target.value,
                            }))
                          }
                          className="max-w-xs rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="">
                            {isDebit
                              ? "-- Pilih nota secara manual --"
                              : "-- Pilih invoice secara manual --"}
                          </option>
                          {isDebit
                            ? unmatchedNonCashReceipts.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.vendorName ?? "Nota"} ·{" "}
                                  {formatRupiah(r.totalAmount ?? 0)} (
                                  {r.docDate ? formatDateId(r.docDate) : "-"})
                                </option>
                              ))
                            : unmatchedApprovedInvoices.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.clientName} · {formatRupiah(i.amount)} (
                                  {formatDateId(i.issuedDate)})
                                </option>
                              ))}
                        </select>
                        <button
                          type="button"
                          disabled={isPending || !selectedTarget}
                          onClick={() =>
                            handleConfirmMatch({
                              bankTransactionId: txn.id,
                              receiptId: isDebit ? selectedTarget : null,
                              invoiceId: isDebit ? null : selectedTarget,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-foreground hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pasangkan</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Nota Non-Tunai yang Belum Direkonsiliasi (Bisa Tandai Tunai) */}
      {unmatchedNonCashReceipts.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-base font-semibold text-foreground">
              Nota Tercatat Belum Direkonsiliasi ({unmatchedNonCashReceipts.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Jika nota dibayar tunai dan tidak muncul di mutasi bank, tandai sebagai tunai.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {unmatchedNonCashReceipts.slice(0, 15).map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {r.vendorName ?? "Vendor tidak diketahui"}
                    {r.costCenterCode ? ` · ${r.costCenterCode}` : ""}
                  </p>
                  <p className="text-xs text-slate-600">
                    {r.docDate ? formatDateId(r.docDate) : "Tanggal kosong"} ·{" "}
                    <span className="tabular-nums">
                      {formatRupiah(r.totalAmount ?? 0)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleMarkCash(r.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-foreground hover:bg-slate-50 disabled:opacity-60"
                >
                  <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tandai Tunai</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Riwayat Pasangan Terkonfirmasi */}
      {matches.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-base font-semibold text-foreground">
              Pasangan Terkonfirmasi
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {matches.map((m) => {
              const txn = txnById.get(m.bank_transaction_id);
              const r = m.receipt_id ? receiptById.get(m.receipt_id) : null;
              const inv = m.invoice_id ? invoiceById.get(m.invoice_id) : null;
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {txn?.description ?? "Mutasi bank"} ↔{" "}
                      {r
                        ? `Nota: ${r.vendorName ?? "Vendor"}`
                        : inv
                          ? `Invoice: ${inv.clientName}`
                          : "Item"}
                    </p>
                    <p className="text-xs text-slate-600">
                      {txn ? formatDateId(txn.txn_date) : "-"} ·{" "}
                      <span className="tabular-nums">
                        {formatRupiah(
                          txn ? (txn.debit > 0 ? txn.debit : txn.credit) : 0,
                        )}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleUnmatch(m.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Batalkan</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

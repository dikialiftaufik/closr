export type InvoiceType = "dp" | "settlement" | "addon";
export type InvoiceStatus = "draft" | "approved" | "sent";

export interface BankCsvColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  debitColumn: string;
  creditColumn: string;
  balanceColumn?: string | null;
}

export interface ParsedBankCsvRow {
  rowNumber: number;
  txnDate: string; // YYYY-MM-DD
  description: string;
  debit: number;
  credit: number;
  balance: number | null;
}

export interface BankCsvRowError {
  rowNumber: number;
  column: string;
  message: string;
}

export interface ParseBankCsvResult {
  rows: ParsedBankCsvRow[];
  errors: BankCsvRowError[];
}

export interface ReconciliationBankTxn {
  id: string;
  txnDate: string;
  description: string;
  debit: number;
  credit: number;
}

export interface ReconciliationReceipt {
  id: string;
  docDate: string | null;
  totalAmount: number | null;
  vendorName: string | null;
  receiptNumber: string | null;
  costCenterCode: string | null;
  status: string;
  paymentMethod: string | null;
}

export interface ReconciliationInvoice {
  id: string;
  issuedDate: string;
  amount: number;
  clientName: string;
  costCenterCode: string | null;
  type: InvoiceType;
  status: InvoiceStatus;
}

export interface ExistingMatchInput {
  bankTransactionId: string;
  receiptId: string | null;
  invoiceId: string | null;
}

export interface ReconciliationCandidate {
  bankTransactionId: string;
  targetType: "receipt" | "invoice";
  targetId: string;
  amount: number;
  dayDiff: number;
  label: string;
  sublabel: string | null;
  targetDate: string;
}

export interface AmbiguousReconciliationGroup {
  bankTransactionId: string;
  candidates: ReconciliationCandidate[];
  reason: string;
}

export interface ReconciliationSuggestionResult {
  singleSuggestions: ReconciliationCandidate[];
  ambiguousGroups: AmbiguousReconciliationGroup[];
  unmatchedBankTxnIds: string[];
}

export interface ClosingReceiptInput {
  id: string;
  status: string;
  totalAmount: number | null;
  vendorName: string | null;
  paymentMethod: string | null;
}

export interface ClosingBankTxnInput {
  id: string;
  txnDate: string;
  description: string;
  debit: number;
  credit: number;
}

export interface ClosingInvoiceInput {
  id: string;
  clientName: string;
  amount: number;
  status: InvoiceStatus;
}

export interface ClosingChecklistResult {
  isReadyToClose: boolean;
  hangingReceipts: ClosingReceiptInput[];
  unmatchedBankTransactions: ClosingBankTxnInput[];
  unreconciledNonCashReceipts: ClosingReceiptInput[];
  draftInvoices: ClosingInvoiceInput[];
}

const MAX_MATCH_DAY_DIFF = 3;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Mengubah string tanggal CSV (`YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`) ke `YYYY-MM-DD`.
 */
export function normalizeCsvDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidYmd(year, month, day)) return null;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (!isValidYmd(year, month, day)) return null;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  return null;
}

/**
 * Mengubah string nominal CSV ke bilangan bulat rupiah (>= 0).
 * Mendukung format Indonesia (`185.000`, `Rp 1.250.000`, `185.000,00`) maupun polos (`185000`).
 */
export function parseCsvRupiahAmount(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === "-") return 0;

  // Hilangkan prefix mata uang dan spasi
  let normalized = cleaned.replace(/rp/gi, "").replace(/\s+/g, "");

  // Tolak nilai negatif eksplisit
  if (normalized.startsWith("-")) return null;

  // Jika berakhiran desimal `,00` atau `.00` (format bank), buang bagian sen
  if (/,\d{1,2}$/.test(normalized) && !/\.\d{1,2}$/.test(normalized)) {
    normalized = normalized.replace(/,\d{1,2}$/, "");
  } else if (/\.\d{2}$/.test(normalized) && !normalized.includes(",")) {
    // Hati-hati: `185.000` punya 3 digit setelah titik, sedangkan `185000.00` punya 2 digit
    normalized = normalized.replace(/\.\d{2}$/, "");
  }

  const digitsOnly = normalized.replace(/[.,]/g, "");
  if (!/^\d+$/.test(digitsOnly)) {
    return null;
  }

  const value = Number.parseInt(digitsOnly, 10);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/**
 * Memvalidasi dan menormalkan baris CSV mutasi bank berdasarkan pemetaan kolom pengguna.
 */
export function parseBankCsvRows(
  rawRows: Array<Record<string, string | undefined>>,
  mapping: BankCsvColumnMapping,
): ParseBankCsvResult {
  const rows: ParsedBankCsvRow[] = [];
  const errors: BankCsvRowError[] = [];

  rawRows.forEach((raw, index) => {
    const rowNumber = index + 2; // Baris 1 adalah header CSV
    const rawDate = (raw[mapping.dateColumn] ?? "").trim();
    const rawDesc = (raw[mapping.descriptionColumn] ?? "").trim();
    const rawDebit = (raw[mapping.debitColumn] ?? "").trim();
    const rawCredit = (raw[mapping.creditColumn] ?? "").trim();
    const rawBalance = mapping.balanceColumn
      ? (raw[mapping.balanceColumn] ?? "").trim()
      : "";

    // Lewati baris yang benar-benar kosong di akhir file
    if (!rawDate && !rawDesc && !rawDebit && !rawCredit) {
      return;
    }

    const txnDate = normalizeCsvDate(rawDate);
    if (!txnDate) {
      errors.push({
        rowNumber,
        column: mapping.dateColumn,
        message: `Format tanggal tidak valid: "${rawDate || "(kosong)"}"`,
      });
    }

    if (!rawDesc) {
      errors.push({
        rowNumber,
        column: mapping.descriptionColumn,
        message: "Keterangan mutasi tidak boleh kosong",
      });
    }

    const debit = parseCsvRupiahAmount(rawDebit);
    if (debit === null) {
      errors.push({
        rowNumber,
        column: mapping.debitColumn,
        message: `Nominal debit tidak valid: "${rawDebit}"`,
      });
    }

    const credit = parseCsvRupiahAmount(rawCredit);
    if (credit === null) {
      errors.push({
        rowNumber,
        column: mapping.creditColumn,
        message: `Nominal kredit tidak valid: "${rawCredit}"`,
      });
    }

    let balance: number | null = null;
    if (mapping.balanceColumn && rawBalance) {
      const parsedBalance = parseCsvRupiahAmount(rawBalance);
      if (parsedBalance === null) {
        errors.push({
          rowNumber,
          column: mapping.balanceColumn,
          message: `Nominal saldo tidak valid: "${rawBalance}"`,
        });
      } else {
        balance = parsedBalance;
      }
    }

    if (debit !== null && credit !== null && debit === 0 && credit === 0) {
      errors.push({
        rowNumber,
        column: `${mapping.debitColumn} / ${mapping.creditColumn}`,
        message: "Salah satu kolom Debit atau Kredit harus lebih dari 0",
      });
    }

    if (txnDate && rawDesc && debit !== null && credit !== null && (debit > 0 || credit > 0)) {
      if (
        !errors.some((e) => e.rowNumber === rowNumber)
      ) {
        rows.push({
          rowNumber,
          txnDate,
          description: rawDesc,
          debit,
          credit,
          balance,
        });
      }
    }
  });

  return { rows, errors };
}

function dateDiffInDays(dateA: string, dateB: string): number | null {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round(Math.abs(a - b) / MS_PER_DAY);
}

/**
 * Mencocokkan mutasi bank yang belum dipasangkan dengan nota (debit) atau invoice (kredit)
 * berdasarkan nominal persis sama dan selisih tanggal maksimal ±3 hari.
 *
 * Aturan T-18 & T-19:
 * - Hanya 1 kandidat (1-ke-1) -> `singleSuggestions` (tetap menunggu konfirmasi manusia).
 * - >1 kandidat atau target yang sama dicocokkan oleh >1 mutasi -> `ambiguousGroups` (sistem tidak memilih sendiri).
 */
export function findReconciliationSuggestions(params: {
  bankTransactions: ReconciliationBankTxn[];
  receipts: ReconciliationReceipt[];
  invoices: ReconciliationInvoice[];
  existingMatches: ExistingMatchInput[];
}): ReconciliationSuggestionResult {
  const matchedTxnIds = new Set(params.existingMatches.map((m) => m.bankTransactionId));
  const matchedReceiptIds = new Set(
    params.existingMatches.map((m) => m.receiptId).filter((id): id is string => Boolean(id)),
  );
  const matchedInvoiceIds = new Set(
    params.existingMatches.map((m) => m.invoiceId).filter((id): id is string => Boolean(id)),
  );

  const eligibleReceipts = params.receipts.filter(
    (r) =>
      !matchedReceiptIds.has(r.id) &&
      (r.status === "auto_recorded" || r.status === "approved") &&
      r.paymentMethod !== "cash" &&
      typeof r.totalAmount === "number" &&
      r.totalAmount > 0 &&
      Boolean(r.docDate),
  );

  const eligibleInvoices = params.invoices.filter(
    (inv) =>
      !matchedInvoiceIds.has(inv.id) &&
      (inv.status === "approved" || inv.status === "sent") &&
      inv.amount > 0 &&
      Boolean(inv.issuedDate),
  );

  const openTxns = params.bankTransactions.filter((t) => !matchedTxnIds.has(t.id));
  const candidatesByTxn = new Map<string, ReconciliationCandidate[]>();
  const targetMatchCounts = new Map<string, number>();

  for (const txn of openTxns) {
    const candidates: ReconciliationCandidate[] = [];

    if (txn.debit > 0) {
      for (const receipt of eligibleReceipts) {
        if (receipt.totalAmount !== txn.debit || !receipt.docDate) continue;
        const dayDiff = dateDiffInDays(txn.txnDate, receipt.docDate);
        if (dayDiff === null || dayDiff > MAX_MATCH_DAY_DIFF) continue;

        const targetKey = `receipt:${receipt.id}`;
        targetMatchCounts.set(targetKey, (targetMatchCounts.get(targetKey) ?? 0) + 1);

        candidates.push({
          bankTransactionId: txn.id,
          targetType: "receipt",
          targetId: receipt.id,
          amount: receipt.totalAmount,
          dayDiff,
          label: receipt.vendorName ?? "Vendor tidak diketahui",
          sublabel: [receipt.costCenterCode, receipt.receiptNumber]
            .filter(Boolean)
            .join(" · ") || null,
          targetDate: receipt.docDate,
        });
      }
    }

    if (txn.credit > 0) {
      for (const invoice of eligibleInvoices) {
        if (invoice.amount !== txn.credit) continue;
        const dayDiff = dateDiffInDays(txn.txnDate, invoice.issuedDate);
        if (dayDiff === null || dayDiff > MAX_MATCH_DAY_DIFF) continue;

        const targetKey = `invoice:${invoice.id}`;
        targetMatchCounts.set(targetKey, (targetMatchCounts.get(targetKey) ?? 0) + 1);

        candidates.push({
          bankTransactionId: txn.id,
          targetType: "invoice",
          targetId: invoice.id,
          amount: invoice.amount,
          dayDiff,
          label: invoice.clientName,
          sublabel: invoice.costCenterCode ?? null,
          targetDate: invoice.issuedDate,
        });
      }
    }

    candidatesByTxn.set(txn.id, candidates);
  }

  const singleSuggestions: ReconciliationCandidate[] = [];
  const ambiguousGroups: AmbiguousReconciliationGroup[] = [];
  const unmatchedBankTxnIds: string[] = [];

  for (const txn of openTxns) {
    const candidates = candidatesByTxn.get(txn.id) ?? [];
    if (candidates.length === 0) {
      unmatchedBankTxnIds.push(txn.id);
      continue;
    }

    if (candidates.length === 1) {
      const only = candidates[0]!;
      const targetKey = `${only.targetType}:${only.targetId}`;
      const sharedTargetCount = targetMatchCounts.get(targetKey) ?? 0;

      if (sharedTargetCount === 1) {
        singleSuggestions.push(only);
      } else {
        ambiguousGroups.push({
          bankTransactionId: txn.id,
          candidates,
          reason:
            "Lebih dari satu mutasi bank cocok ke item yang sama. Pilih pasangan secara manual.",
        });
      }
      continue;
    }

    ambiguousGroups.push({
      bankTransactionId: txn.id,
      candidates,
      reason: `Ditemukan ${candidates.length} kandidat dengan nominal sama dalam ±${MAX_MATCH_DAY_DIFF} hari. Sistem tidak memilih otomatis.`,
    });
  }

  return {
    singleSuggestions,
    ambiguousGroups,
    unmatchedBankTxnIds,
  };
}

/**
 * Validasi perpindahan status invoice: `draft` -> `approved` -> `sent`.
 */
export function canTransitionInvoiceStatus(
  from: InvoiceStatus,
  to: InvoiceStatus,
): boolean {
  if (from === "draft" && to === "approved") return true;
  if (from === "approved" && to === "sent") return true;
  return false;
}

/**
 * Menyusun daftar periksa tutup buku (F9):
 * 1. Nota menggantung (`needs_review`, `needs_clarification`, `revision_requested`, `failed`)
 * 2. Mutasi bank tanpa pasangan
 * 3. Nota non-tunai tercatat yang belum direkonsiliasi
 * 4. Invoice masih berstatus draft
 */
export function buildClosingChecklist(params: {
  receipts: ClosingReceiptInput[];
  bankTransactions: ClosingBankTxnInput[];
  invoices: ClosingInvoiceInput[];
  matches: ExistingMatchInput[];
}): ClosingChecklistResult {
  const matchedTxnIds = new Set(params.matches.map((m) => m.bankTransactionId));
  const matchedReceiptIds = new Set(
    params.matches.map((m) => m.receiptId).filter((id): id is string => Boolean(id)),
  );

  const hangingStatuses = new Set([
    "needs_review",
    "needs_clarification",
    "revision_requested",
    "failed",
    "received",
    "extracting",
  ]);

  const hangingReceipts = params.receipts.filter((r) => hangingStatuses.has(r.status));
  const unmatchedBankTransactions = params.bankTransactions.filter(
    (b) => !matchedTxnIds.has(b.id),
  );
  const unreconciledNonCashReceipts = params.receipts.filter(
    (r) =>
      (r.status === "auto_recorded" || r.status === "approved") &&
      r.paymentMethod !== "cash" &&
      !matchedReceiptIds.has(r.id),
  );
  const draftInvoices = params.invoices.filter((inv) => inv.status === "draft");

  const isReadyToClose =
    hangingReceipts.length === 0 &&
    unmatchedBankTransactions.length === 0 &&
    unreconciledNonCashReceipts.length === 0 &&
    draftInvoices.length === 0;

  return {
    isReadyToClose,
    hangingReceipts,
    unmatchedBankTransactions,
    unreconciledNonCashReceipts,
    draftInvoices,
  };
}

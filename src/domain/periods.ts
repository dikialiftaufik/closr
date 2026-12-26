import {
  buildClosingChecklist,
  type ClosingBankTxnInput,
  type ClosingChecklistResult,
  type ClosingInvoiceInput,
  type ClosingReceiptInput,
  type ExistingMatchInput,
  type InvoiceStatus,
} from "./reconciliation";

export type PeriodStatus = "open" | "closed";
export type PeriodActorRole = "owner" | "finance";

const PERIOD_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_DATE_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

export function isValidPeriodMonth(month: string): boolean {
  return PERIOD_MONTH_PATTERN.test(month.trim());
}

/**
 * Mengambil kunci bulan `YYYY-MM` dari tanggal ISO `YYYY-MM-DD`.
 */
export function extractPeriodMonth(
  isoDate: string | null | undefined,
): string | null {
  if (!isoDate) return null;
  const trimmed = isoDate.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) return null;
  return `${match[1]}-${match[2]}`;
}

/**
 * Mengambil kunci bulan `YYYY-MM` dari timestamp UTC menggunakan zona waktu `Asia/Jakarta`.
 */
export function extractJakartaPeriodMonth(
  isoTimestamp: string | null | undefined,
): string | null {
  if (!isoTimestamp) return null;
  const parsedMs = Date.parse(isoTimestamp);
  if (Number.isNaN(parsedMs)) return null;
  const jakarta = new Date(parsedMs + JAKARTA_OFFSET_MS);
  const year = jakarta.getUTCFullYear();
  const month = String(jakarta.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * Memformat `YYYY-MM` menjadi label bulan Indonesia (contoh: `Desember 2026`).
 */
export function formatPeriodMonthLabel(month: string): string {
  if (!isValidPeriodMonth(month)) return month;
  const [yearStr, monthStr] = month.split("-");
  const monthNames = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const idx = Number(monthStr) - 1;
  return `${monthNames[idx] ?? monthStr} ${yearStr}`;
}

/**
 * F14: Hanya invoice yang sudah disetujui (`approved` atau `sent`) yang boleh diunduh sebagai PDF.
 */
export function canDownloadInvoicePdf(
  status: InvoiceStatus,
): { allowed: true } | { allowed: false; error: string } {
  if (status === "approved" || status === "sent") {
    return { allowed: true };
  }
  return {
    allowed: false,
    error:
      "Invoice berstatus draf belum dapat diunduh sebagai PDF. Setujui invoice terlebih dahulu.",
  };
}

/**
 * F15: Menolak perubahan data jika periode `YYYY-MM` sudah ditutup.
 */
export function assertPeriodOpen(
  month: string | null,
  closedMonths: ReadonlySet<string>,
): { allowed: true } | { allowed: false; error: string } {
  if (!month) return { allowed: true };
  if (closedMonths.has(month)) {
    return {
      allowed: false,
      error: `Periode ${formatPeriodMonthLabel(month)} (${month}) sudah ditutup dan terkunci. Data pada periode ini tidak dapat diubah.`,
    };
  }
  return { allowed: true };
}

/**
 * F15: Memvalidasi syarat tutup periode:
 * 1. Format bulan valid (`YYYY-MM`)
 * 2. Hanya Owner yang berwenang menutup periode
 * 3. Periode belum berstatus `closed`
 * 4. Seluruh daftar periksa tutup buku pada periode tersebut bersih
 */
export function canClosePeriod(input: {
  actorRole: PeriodActorRole;
  month: string;
  currentStatus: PeriodStatus;
  checklist: ClosingChecklistResult;
}): { allowed: true } | { allowed: false; error: string } {
  if (!isValidPeriodMonth(input.month)) {
    return {
      allowed: false,
      error: "Format periode tidak valid. Gunakan format YYYY-MM.",
    };
  }

  if (input.actorRole !== "owner") {
    return {
      allowed: false,
      error: "Hanya Pemilik Usaha yang dapat menutup periode bulanan.",
    };
  }

  if (input.currentStatus === "closed") {
    return {
      allowed: false,
      error: `Periode ${formatPeriodMonthLabel(input.month)} sudah ditutup sebelumnya.`,
    };
  }

  if (!input.checklist.isReadyToClose) {
    const reasons: string[] = [];
    if (input.checklist.hangingReceipts.length > 0) {
      reasons.push(`${input.checklist.hangingReceipts.length} nota menggantung`);
    }
    if (input.checklist.unmatchedBankTransactions.length > 0) {
      reasons.push(
        `${input.checklist.unmatchedBankTransactions.length} mutasi bank tanpa pasangan`,
      );
    }
    if (input.checklist.unreconciledNonCashReceipts.length > 0) {
      reasons.push(
        `${input.checklist.unreconciledNonCashReceipts.length} nota non-tunai belum direkonsiliasi`,
      );
    }
    if (input.checklist.draftInvoices.length > 0) {
      reasons.push(`${input.checklist.draftInvoices.length} invoice masih draf`);
    }
    return {
      allowed: false,
      error: `Periode ${formatPeriodMonthLabel(input.month)} belum dapat ditutup karena masih ada ${reasons.join(", ")}.`,
    };
  }

  return { allowed: true };
}

export interface PeriodScopedReceiptInput extends ClosingReceiptInput {
  docDate: string | null;
  createdAt: string;
}

export interface PeriodScopedInvoiceInput extends ClosingInvoiceInput {
  issuedDate: string;
}

/**
 * Menyusun daftar periksa tutup buku khusus untuk satu periode `YYYY-MM`.
 */
export function buildPeriodClosingChecklist(params: {
  month: string;
  receipts: PeriodScopedReceiptInput[];
  bankTransactions: ClosingBankTxnInput[];
  invoices: PeriodScopedInvoiceInput[];
  matches: ExistingMatchInput[];
}): ClosingChecklistResult {
  const monthReceipts = params.receipts.filter((r) => {
    const m =
      extractPeriodMonth(r.docDate) ?? extractJakartaPeriodMonth(r.createdAt);
    return m === params.month;
  });

  const monthBankTxns = params.bankTransactions.filter(
    (b) => extractPeriodMonth(b.txnDate) === params.month,
  );

  const monthInvoices = params.invoices.filter(
    (inv) => extractPeriodMonth(inv.issuedDate) === params.month,
  );

  return buildClosingChecklist({
    receipts: monthReceipts,
    bankTransactions: monthBankTxns,
    invoices: monthInvoices,
    matches: params.matches,
  });
}

/**
 * Mengumpulkan daftar periode `YYYY-MM` unik terurut dari yang paling baru.
 */
export function collectAvailablePeriodMonths(params: {
  receipts: Array<{ docDate: string | null; createdAt: string }>;
  bankTransactions: Array<{ txnDate: string }>;
  invoices: Array<{ issuedDate: string }>;
  periods: Array<{ month: string }>;
  fallbackMonth: string;
}): string[] {
  const months = new Set<string>();
  if (isValidPeriodMonth(params.fallbackMonth)) {
    months.add(params.fallbackMonth);
  }
  for (const p of params.periods) {
    if (isValidPeriodMonth(p.month)) months.add(p.month);
  }
  for (const r of params.receipts) {
    const m =
      extractPeriodMonth(r.docDate) ?? extractJakartaPeriodMonth(r.createdAt);
    if (m) months.add(m);
  }
  for (const b of params.bankTransactions) {
    const m = extractPeriodMonth(b.txnDate);
    if (m) months.add(m);
  }
  for (const inv of params.invoices) {
    const m = extractPeriodMonth(inv.issuedDate);
    if (m) months.add(m);
  }

  return Array.from(months).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

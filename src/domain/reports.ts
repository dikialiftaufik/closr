import { z } from "zod";
import type { CostCenterType, InvoiceStatus, ReceiptStatus } from "@/db/types";

export const SUMMARY_FIELDS = [
  "company_name",
  "period",
  "cost_center_code",
  "cost_center_name",
  "total_revenue",
  "total_expense",
  "profit",
] as const;

export const ROW_FIELDS = [
  "rows.date",
  "rows.receipt_number",
  "rows.vendor",
  "rows.description",
  "rows.category",
  "rows.coa_code",
  "rows.amount",
  "rows.payment_method",
  "rows.status",
] as const;

export const ALL_TEMPLATE_FIELDS = [...SUMMARY_FIELDS, ...ROW_FIELDS] as const;

export type SummaryField = (typeof SUMMARY_FIELDS)[number];
export type RowField = (typeof ROW_FIELDS)[number];
export type TemplateField = (typeof ALL_TEMPLATE_FIELDS)[number];

export const SUMMARY_FIELD_SET: ReadonlySet<string> = new Set(SUMMARY_FIELDS);
export const ROW_FIELD_SET: ReadonlySet<string> = new Set(ROW_FIELDS);
export const ALL_TEMPLATE_FIELD_SET: ReadonlySet<string> = new Set(
  ALL_TEMPLATE_FIELDS,
);

export const TEMPLATE_FIELD_LABELS: Record<TemplateField, string> = {
  company_name: "Nama Perusahaan",
  period: "Periode",
  cost_center_code: "Kode Trip / Vila",
  cost_center_name: "Nama Trip / Vila",
  total_revenue: "Total Pendapatan",
  total_expense: "Total Pengeluaran",
  profit: "Laba / Rugi (Draf)",
  "rows.date": "Tanggal Nota",
  "rows.receipt_number": "Nomor Nota",
  "rows.vendor": "Vendor",
  "rows.description": "Deskripsi / Item",
  "rows.category": "Kategori",
  "rows.coa_code": "Kode Akun (COA)",
  "rows.amount": "Nominal (Rp)",
  "rows.payment_method": "Metode Bayar",
  "rows.status": "Status Nota",
};

export const BUILTIN_REPORT_TYPES = [
  "expense_by_category",
  "pnl_trip",
  "pnl_villa",
  "journal_csv",
] as const;

export type BuiltinReportType = (typeof BUILTIN_REPORT_TYPES)[number];

export const BUILTIN_REPORT_META: Record<
  BuiltinReportType,
  {
    title: string;
    description: string;
    defaultFormat: "xlsx" | "csv";
    costCenterFilterType?: CostCenterType;
  }
> = {
  expense_by_category: {
    title: "Pengeluaran per Kategori",
    description: "Rekap total pengeluaran per kategori dan daftar nota tercatat.",
    defaultFormat: "xlsx",
  },
  pnl_trip: {
    title: "Laba-Rugi per Trip (Draf)",
    description:
      "Ringkasan pendapatan invoice disetujui dikurangi pengeluaran per trip.",
    defaultFormat: "xlsx",
    costCenterFilterType: "trip",
  },
  pnl_villa: {
    title: "Laba-Rugi per Unit Vila (Draf)",
    description:
      "Ringkasan pendapatan invoice disetujui dikurangi pengeluaran per unit vila.",
    defaultFormat: "xlsx",
    costCenterFilterType: "villa",
  },
  journal_csv: {
    title: "Jurnal CSV",
    description:
      "Daftar jurnal debit/kredit siap impor ke software akuntansi (CSV/Excel).",
    defaultFormat: "csv",
  },
};

export const MAX_TEMPLATE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB sesuai AI_PIPELINE.md

export const templateFieldEnumSchema = z.enum(ALL_TEMPLATE_FIELDS);

export const headerMappingItemSchema = z.object({
  header: z.string().min(1),
  colIndex: z.number().int().min(1).optional(),
  field: templateFieldEnumSchema.nullable(),
});

export type HeaderMappingItem = z.infer<typeof headerMappingItemSchema>;

export const templateMappingSchema = z.object({
  mode: z.enum(["placeholder", "header"]),
  sheetName: z.string().min(1),
  headerRowIndex: z.number().int().min(1).nullable().default(null),
  detectedPlaceholders: z.array(z.string()).default([]),
  columns: z.array(headerMappingItemSchema).default([]),
  warnings: z.array(z.string()).default([]),
});

export type TemplateMapping = z.infer<typeof templateMappingSchema>;

export const aiHeaderMappingResponseSchema = z.array(
  z.object({
    header: z.string(),
    field: z.string().nullable(),
  }),
);

export interface ReportSummary {
  company_name: string;
  period: string;
  cost_center_code: string;
  cost_center_name: string;
  total_revenue: number;
  total_expense: number;
  profit: number;
}

export interface ReportRow {
  date: string;
  receipt_number: string;
  vendor: string;
  description: string;
  category: string;
  coa_code: string;
  amount: number;
  payment_method: string;
  status: string;
  cost_center_code: string;
  cost_center_name: string;
  cost_center_type: CostCenterType | null;
}

export interface ReportDataset {
  summary: ReportSummary;
  rows: ReportRow[];
}

export interface ReportReceiptInput {
  id: string;
  receipt_number: string | null;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  coa_code: string | null;
  payment_method: string | null;
  status: ReceiptStatus;
  vendor_name: string | null;
  cost_center_id: string | null;
  cost_center_code: string | null;
  cost_center_name: string | null;
  cost_center_type: CostCenterType | null;
  description: string | null;
}

export interface ReportInvoiceInput {
  id: string;
  cost_center_id: string;
  cost_center_code: string | null;
  cost_center_name: string | null;
  cost_center_type: CostCenterType | null;
  type: "dp" | "settlement" | "addon";
  client_name: string;
  amount: number;
  issued_date: string;
  status: InvoiceStatus;
  notes: string | null;
}

export interface ReportCostCenterInput {
  id: string;
  type: CostCenterType;
  code: string;
  name: string;
}

export interface ExpenseByCategoryItem {
  category: string;
  receiptCount: number;
  totalAmount: number;
}

export interface ProfitLossCostCenterItem {
  costCenterId: string;
  code: string;
  name: string;
  type: CostCenterType;
  revenue: number;
  expense: number;
  profit: number;
}

export interface JournalEntryRow {
  date: string;
  reference: string;
  cost_center_code: string;
  coa_code: string;
  description: string;
  debit: number;
  credit: number;
}

export const RECORDED_RECEIPT_STATUSES: ReadonlySet<ReceiptStatus> = new Set([
  "auto_recorded",
  "approved",
]);

export const RECORDED_INVOICE_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  "approved",
  "sent",
]);

const FORMULA_TRIGGER_RE = /^[\t\r\n ]*[=+\-@]/;

/**
 * Cek apakah teks berpotensi dieksekusi sebagai rumus di Excel/Calc/Sheets (T-22).
 * Sesuai AI_PIPELINE.md: teks yang diawali `=`, `+`, `-`, atau `@` wajib ditulis sebagai teks.
 */
export function isSpreadsheetFormulaTrigger(value: string): boolean {
  return FORMULA_TRIGGER_RE.test(value);
}

/**
 * Sanitasi teks untuk ekspor spreadsheet (Excel & CSV) agar tidak dieksekusi sebagai rumus (T-22).
 * Karakter pemicu di awal teks (`=`, `+`, `-`, `@`) diberi awalan apostrof tunggal `'`.
 */
export function sanitizeSpreadsheetText(value: string): string {
  if (value.length === 0) return "";
  if (isSpreadsheetFormulaTrigger(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Konversi nilai sel apa pun menjadi aman untuk diekspor ke spreadsheet.
 * Angka tetap disimpan sebagai angka agar bisa dijumlahkan; string disanitasi dari formula injection.
 */
export function sanitizeSpreadsheetCell(
  value: string | number | null | undefined,
): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  return sanitizeSpreadsheetText(value);
}

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

/**
 * Ekstrak semua nama penanda `{{field}}` dari sebuah teks sel.
 */
export function extractPlaceholdersFromText(text: string): string[] {
  const found: string[] = [];
  let match: RegExpExecArray | null;
  const re = new RegExp(PLACEHOLDER_REGEX.source, "g");
  while ((match = re.exec(text)) !== null) {
    if (match[1]) {
      found.push(match[1]);
    }
  }
  return found;
}

/**
 * Validasi daftar nama penanda `{{...}}` terhadap field yang didukung.
 * Jika ada penanda yang tidak dikenal, kembalikan pesan sesuai DESIGN.md:
 * "Penanda {nama} tidak dikenal."
 */
export function validateTemplatePlaceholders(
  placeholders: string[],
): { ok: true } | { ok: false; unknownField: string; error: string } {
  for (const name of placeholders) {
    if (!ALL_TEMPLATE_FIELD_SET.has(name)) {
      return {
        ok: false,
        unknownField: name,
        error: `Penanda ${name} tidak dikenal.`,
      };
    }
  }
  return { ok: true };
}

/**
 * Pastikan template perusahaan sudah disetujui sebelum dipakai (T-21).
 */
export function assertTemplateApproved(template: {
  name: string;
  approved_by: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (!template.approved_by) {
    return {
      ok: false,
      error: `Template "${template.name}" belum disetujui. Tinjau dan setujui pemetaan kolom terlebih dahulu.`,
    };
  }
  return { ok: true };
}

/**
 * Filter tanggal YYYY-MM-DD berdasarkan periode YYYY-MM (atau kosong untuk semua periode).
 */
export function matchesPeriod(
  isoDate: string | null | undefined,
  period?: string | null,
): boolean {
  if (!period || period === "all") return true;
  if (!isoDate) return false;
  return isoDate.startsWith(period);
}

const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  received: "Diterima",
  extracting: "Membaca",
  auto_recorded: "Tercatat Otomatis",
  needs_clarification: "Perlu Klarifikasi",
  needs_review: "Menunggu Tinjauan",
  approved: "Disetujui",
  rejected: "Ditolak",
  revision_requested: "Minta Revisi",
  failed: "Gagal",
};

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Tunai",
  transfer: "Transfer",
  card: "Kartu",
  ewallet: "E-Wallet",
  other: "Lainnya",
};

/**
 * Susun dataset laporan utama (ringkasan + baris nota tercatat) dengan filter periode,
 * cost center tertentu, atau tipe cost center (trip/villa).
 */
export function buildReportDataset(params: {
  companyName: string;
  period?: string | null;
  costCenterId?: string | null;
  costCenterType?: CostCenterType | null;
  costCenters: ReportCostCenterInput[];
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
}): ReportDataset {
  const {
    companyName,
    period,
    costCenterId,
    costCenterType,
    costCenters,
    receipts,
    invoices,
  } = params;

  const selectedCc = costCenterId
    ? costCenters.find((c) => c.id === costCenterId) ?? null
    : null;

  const filteredReceipts = receipts.filter((r) => {
    if (!RECORDED_RECEIPT_STATUSES.has(r.status)) return false;
    if (!matchesPeriod(r.doc_date, period)) return false;
    if (costCenterId && r.cost_center_id !== costCenterId) return false;
    if (costCenterType && r.cost_center_type !== costCenterType) return false;
    return true;
  });

  const filteredInvoices = invoices.filter((inv) => {
    if (!RECORDED_INVOICE_STATUSES.has(inv.status)) return false;
    if (!matchesPeriod(inv.issued_date, period)) return false;
    if (costCenterId && inv.cost_center_id !== costCenterId) return false;
    if (costCenterType && inv.cost_center_type !== costCenterType) return false;
    return true;
  });

  const sortedReceipts = [...filteredReceipts].sort((a, b) => {
    const dateA = a.doc_date ?? "";
    const dateB = b.doc_date ?? "";
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    return (a.receipt_number ?? a.id).localeCompare(b.receipt_number ?? b.id);
  });

  const rows: ReportRow[] = sortedReceipts.map((r) => ({
    date: r.doc_date ?? "",
    receipt_number: r.receipt_number ?? "-",
    vendor: r.vendor_name ?? "Vendor Tidak Diketahui",
    description: r.description ?? r.vendor_name ?? "Pengeluaran",
    category: r.category ?? "lainnya",
    coa_code: r.coa_code ?? "-",
    amount: Math.trunc(r.total_amount ?? 0),
    payment_method: r.payment_method
      ? (PAYMENT_LABELS[r.payment_method] ?? r.payment_method)
      : "-",
    status: RECEIPT_STATUS_LABELS[r.status] ?? r.status,
    cost_center_code: r.cost_center_code ?? "-",
    cost_center_name: r.cost_center_name ?? "-",
    cost_center_type: r.cost_center_type,
  }));

  const totalExpense = rows.reduce((sum, r) => sum + r.amount, 0);
  const totalRevenue = filteredInvoices.reduce(
    (sum, inv) => sum + Math.trunc(inv.amount),
    0,
  );

  const periodLabel = period && period !== "all" ? period : "Semua Periode";
  const costCenterCode = selectedCc
    ? selectedCc.code
    : costCenterType === "trip"
      ? "SEMUA-TRIP"
      : costCenterType === "villa"
        ? "SEMUA-VILA"
        : "SEMUA";
  const costCenterName = selectedCc
    ? selectedCc.name
    : costCenterType === "trip"
      ? "Semua Trip"
      : costCenterType === "villa"
        ? "Semua Unit Vila"
        : "Semua Trip & Vila";

  return {
    summary: {
      company_name: companyName,
      period: periodLabel,
      cost_center_code: costCenterCode,
      cost_center_name: costCenterName,
      total_revenue: totalRevenue,
      total_expense: totalExpense,
      profit: totalRevenue - totalExpense,
    },
    rows,
  };
}

/**
 * Rekap pengeluaran per kategori dari baris laporan.
 */
export function buildExpenseByCategory(
  rows: ReportRow[],
): ExpenseByCategoryItem[] {
  const map = new Map<string, { receiptCount: number; totalAmount: number }>();
  for (const row of rows) {
    const key = row.category || "lainnya";
    const existing = map.get(key) ?? { receiptCount: 0, totalAmount: 0 };
    existing.receiptCount += 1;
    existing.totalAmount += row.amount;
    map.set(key, existing);
  }
  return Array.from(map.entries())
    .map(([category, stats]) => ({
      category,
      receiptCount: stats.receiptCount,
      totalAmount: stats.totalAmount,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

/**
 * Rekap Laba-Rugi (draf) per cost center (trip atau villa).
 */
export function buildProfitLossByCostCenter(params: {
  costCenters: ReportCostCenterInput[];
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
  type: CostCenterType;
  period?: string | null;
  costCenterId?: string | null;
}): ProfitLossCostCenterItem[] {
  const { costCenters, receipts, invoices, type, period, costCenterId } = params;

  const targetCenters = costCenters.filter((cc) => {
    if (cc.type !== type) return false;
    if (costCenterId && cc.id !== costCenterId) return false;
    return true;
  });

  const revenueMap = new Map<string, number>();
  for (const inv of invoices) {
    if (!RECORDED_INVOICE_STATUSES.has(inv.status)) continue;
    if (!matchesPeriod(inv.issued_date, period)) continue;
    revenueMap.set(
      inv.cost_center_id,
      (revenueMap.get(inv.cost_center_id) ?? 0) + Math.trunc(inv.amount),
    );
  }

  const expenseMap = new Map<string, number>();
  for (const r of receipts) {
    if (!RECORDED_RECEIPT_STATUSES.has(r.status)) continue;
    if (!matchesPeriod(r.doc_date, period)) continue;
    if (!r.cost_center_id) continue;
    expenseMap.set(
      r.cost_center_id,
      (expenseMap.get(r.cost_center_id) ?? 0) + Math.trunc(r.total_amount ?? 0),
    );
  }

  return targetCenters
    .map((cc) => {
      const revenue = revenueMap.get(cc.id) ?? 0;
      const expense = expenseMap.get(cc.id) ?? 0;
      return {
        costCenterId: cc.id,
        code: cc.code,
        name: cc.name,
        type: cc.type,
        revenue,
        expense,
        profit: revenue - expense,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * Susun baris Jurnal (Debit/Kredit) dari nota tercatat dan invoice disetujui.
 */
export function buildJournalEntries(params: {
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
  period?: string | null;
  costCenterId?: string | null;
}): JournalEntryRow[] {
  const { receipts, invoices, period, costCenterId } = params;
  const entries: JournalEntryRow[] = [];

  for (const r of receipts) {
    if (!RECORDED_RECEIPT_STATUSES.has(r.status)) continue;
    if (!matchesPeriod(r.doc_date, period)) continue;
    if (costCenterId && r.cost_center_id !== costCenterId) continue;

    const amount = Math.trunc(r.total_amount ?? 0);
    const date = r.doc_date ?? "";
    const ref = r.receipt_number ?? r.id.slice(0, 8);
    const ccCode = r.cost_center_code ?? "-";
    const vendor = r.vendor_name ?? "Vendor";
    const desc = `${vendor} - ${r.category ?? "operasional"}`;

    // Debit: Beban (COA pengeluaran)
    entries.push({
      date,
      reference: ref,
      cost_center_code: ccCode,
      coa_code: r.coa_code ?? "5100",
      description: desc,
      debit: amount,
      credit: 0,
    });

    // Kredit: Kas/Bank
    entries.push({
      date,
      reference: ref,
      cost_center_code: ccCode,
      coa_code: r.payment_method === "cash" ? "1101" : "1102",
      description: `Pembayaran ${vendor}`,
      debit: 0,
      credit: amount,
    });
  }

  for (const inv of invoices) {
    if (!RECORDED_INVOICE_STATUSES.has(inv.status)) continue;
    if (!matchesPeriod(inv.issued_date, period)) continue;
    if (costCenterId && inv.cost_center_id !== costCenterId) continue;

    const amount = Math.trunc(inv.amount);
    const ref = `INV-${inv.id.slice(0, 8).toUpperCase()}`;
    const ccCode = inv.cost_center_code ?? "-";
    const desc = `Pendapatan ${inv.client_name} (${inv.type.toUpperCase()})`;

    // Debit: Kas/Piutang
    entries.push({
      date: inv.issued_date,
      reference: ref,
      cost_center_code: ccCode,
      coa_code: "1102",
      description: desc,
      debit: amount,
      credit: 0,
    });

    // Kredit: Pendapatan
    entries.push({
      date: inv.issued_date,
      reference: ref,
      cost_center_code: ccCode,
      coa_code: "4100",
      description: desc,
      debit: 0,
      credit: amount,
    });
  }

  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Ambil nilai field ringkasan atau field baris secara terstruktur.
 */
export function resolveSummaryFieldValue(
  summary: ReportSummary,
  field: SummaryField,
): string | number {
  return summary[field];
}

export function resolveRowFieldValue(
  row: ReportRow,
  field: RowField,
): string | number {
  switch (field) {
    case "rows.date":
      return row.date;
    case "rows.receipt_number":
      return row.receipt_number;
    case "rows.vendor":
      return row.vendor;
    case "rows.description":
      return row.description;
    case "rows.category":
      return row.category;
    case "rows.coa_code":
      return row.coa_code;
    case "rows.amount":
      return row.amount;
    case "rows.payment_method":
      return row.payment_method;
    case "rows.status":
      return row.status;
  }
}

/**
 * Serialisasi tabel ke CSV RFC-4180 dengan sanitasi formula injection (T-22).
 */
export function serializeCsvSafe(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const escapeCsvCell = (val: string | number | null | undefined): string => {
    const safe = sanitizeSpreadsheetCell(val);
    const str = String(safe);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return lines.join("\r\n");
}

const HEURISTIC_HEADER_MAP: Array<{ pattern: RegExp; field: RowField }> = [
  { pattern: /\b(tanggal|tgl|date)\b/i, field: "rows.date" },
  {
    pattern: /\b(no\.?\s*nota|nomor\s*nota|no\.?\s*bukti|receipt|ref)\b/i,
    field: "rows.receipt_number",
  },
  {
    pattern: /\b(vendor|toko|merchant|supplier|penerima|nama\s*toko)\b/i,
    field: "rows.vendor",
  },
  {
    pattern: /\b(deskripsi|keterangan|uraian|item|description|detail)\b/i,
    field: "rows.description",
  },
  { pattern: /\b(kategori|category|jenis)\b/i, field: "rows.category" },
  { pattern: /\b(coa|akun|kode\s*akun|account)\b/i, field: "rows.coa_code" },
  {
    pattern: /\b(nominal|jumlah|total|nilai|harga|amount|biaya|rp)\b/i,
    field: "rows.amount",
  },
  {
    pattern: /\b(metode|bayar|pembayaran|payment|kas\/bank)\b/i,
    field: "rows.payment_method",
  },
  { pattern: /\b(status|state)\b/i, field: "rows.status" },
];

/**
 * Saran pemetaan deterministik (fallback saat API Gemini tidak tersedia atau gagal).
 * Tetap hanya saran; pengguna tetap wajib meninjau & menyetujui (T-21).
 */
export function suggestHeaderMappingHeuristic(
  headers: Array<{ header: string; colIndex: number }>,
): HeaderMappingItem[] {
  const used = new Set<string>();
  return headers.map(({ header, colIndex }) => {
    const matched = HEURISTIC_HEADER_MAP.find(
      ({ pattern, field }) => pattern.test(header) && !used.has(field),
    );
    if (matched) {
      used.add(matched.field);
      return { header, colIndex, field: matched.field };
    }
    return { header, colIndex, field: null };
  });
}

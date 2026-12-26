import { describe, expect, it } from "vitest";
import {
  assertTemplateApproved,
  buildExpenseByCategory,
  buildJournalEntries,
  buildProfitLossByCostCenter,
  buildReportDataset,
  extractPlaceholdersFromText,
  isSpreadsheetFormulaTrigger,
  sanitizeSpreadsheetCell,
  sanitizeSpreadsheetText,
  serializeCsvSafe,
  suggestHeaderMappingHeuristic,
  validateTemplatePlaceholders,
  type ReportCostCenterInput,
  type ReportInvoiceInput,
  type ReportReceiptInput,
} from "@/domain/reports";

const COST_CENTERS: ReportCostCenterInput[] = [
  { id: "cc-trip-1", type: "trip", code: "BALI-012", name: "Bali Family Trip" },
  { id: "cc-villa-1", type: "villa", code: "VILA-01", name: "Villa Canggu A" },
];

const RECEIPTS: ReportReceiptInput[] = [
  {
    id: "r-1",
    receipt_number: "INV-001",
    doc_date: "2026-12-10",
    total_amount: 185000,
    category: "konsumsi",
    coa_code: "5102",
    payment_method: "cash",
    status: "auto_recorded",
    vendor_name: "Toko Sari Rasa",
    cost_center_id: "cc-trip-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    description: "Makan siang grup",
  },
  {
    id: "r-2",
    receipt_number: "INV-002",
    doc_date: "2026-12-12",
    total_amount: 500000,
    category: "transport",
    coa_code: "5101",
    payment_method: "transfer",
    status: "approved",
    vendor_name: "=1+1",
    cost_center_id: "cc-trip-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    description: "Sewa mobil",
  },
  {
    id: "r-3",
    receipt_number: "INV-003",
    doc_date: "2026-12-15",
    total_amount: 999999,
    category: "konsumsi",
    coa_code: "5102",
    payment_method: "cash",
    status: "rejected",
    vendor_name: "Vendor Ditolak",
    cost_center_id: "cc-trip-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    description: "Tidak boleh masuk laporan",
  },
  {
    id: "r-4",
    receipt_number: "VL-001",
    doc_date: "2026-12-14",
    total_amount: 350000,
    category: "operasional",
    coa_code: "5201",
    payment_method: "transfer",
    status: "auto_recorded",
    vendor_name: "Laundry Bersih",
    cost_center_id: "cc-villa-1",
    cost_center_code: "VILA-01",
    cost_center_name: "Villa Canggu A",
    cost_center_type: "villa",
    description: "Laundry linen",
  },
];

const INVOICES: ReportInvoiceInput[] = [
  {
    id: "inv-1",
    cost_center_id: "cc-trip-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    type: "dp",
    client_name: "Keluarga Santoso",
    amount: 3000000,
    issued_date: "2026-12-05",
    status: "approved",
    notes: "DP 50%",
  },
  {
    id: "inv-2",
    cost_center_id: "cc-trip-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    type: "settlement",
    client_name: "Keluarga Santoso",
    amount: 2000000,
    issued_date: "2026-12-08",
    status: "draft",
    notes: "Belum disetujui",
  },
  {
    id: "inv-3",
    cost_center_id: "cc-villa-1",
    cost_center_code: "VILA-01",
    cost_center_name: "Villa Canggu A",
    cost_center_type: "villa",
    type: "settlement",
    client_name: "Tamu Vila",
    amount: 4500000,
    issued_date: "2026-12-11",
    status: "sent",
    notes: null,
  },
];

describe("reports domain (M5)", () => {
  describe("sanitasi formula spreadsheet (T-22)", () => {
    it("menandai awalan =, +, -, @ sebagai pemicu formula", () => {
      expect(isSpreadsheetFormulaTrigger("=1+1")).toBe(true);
      expect(isSpreadsheetFormulaTrigger("+SUM(A1:A2)")).toBe(true);
      expect(isSpreadsheetFormulaTrigger("-100+20")).toBe(true);
      expect(isSpreadsheetFormulaTrigger("@cmd")).toBe(true);
      expect(isSpreadsheetFormulaTrigger("  =1+1")).toBe(true);
      expect(isSpreadsheetFormulaTrigger("Toko Sari Rasa")).toBe(false);
    });

    it("memberi awalan apostrof pada teks pemicu formula namun membiarkan angka", () => {
      expect(sanitizeSpreadsheetText("=1+1")).toBe("'=1+1");
      expect(sanitizeSpreadsheetText("+123")).toBe("'+123");
      expect(sanitizeSpreadsheetText("-abc")).toBe("'-abc");
      expect(sanitizeSpreadsheetText("@vendor")).toBe("'@vendor");
      expect(sanitizeSpreadsheetText("Toko Aman")).toBe("Toko Aman");
      expect(sanitizeSpreadsheetCell(185000)).toBe(185000);
      expect(sanitizeSpreadsheetCell(-50000)).toBe(-50000);
    });

    it("mengekspor CSV dengan vendor =1+1 sebagai teks aman", () => {
      const csv = serializeCsvSafe(["Vendor", "Nominal"], [
        ["=1+1", 500000],
        ['Toko "Besar", Bali', 185000],
      ]);
      expect(csv).toContain("'=1+1,500000");
      expect(csv).toContain('"Toko ""Besar"", Bali",185000');
    });
  });

  describe("validasi penanda template & persetujuan (T-20, T-21)", () => {
    it("mengekstrak dan memvalidasi penanda yang dikenal", () => {
      const found = extractPlaceholdersFromText(
        "Perusahaan: {{company_name}} ({{period}})",
      );
      expect(found).toEqual(["company_name", "period"]);
      expect(validateTemplatePlaceholders(found)).toEqual({ ok: true });
    });

    it("menolak penanda yang tidak dikenal dengan pesan sesuai DESIGN.md", () => {
      const res = validateTemplatePlaceholders(["company_name", "nama_asing"]);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.unknownField).toBe("nama_asing");
        expect(res.error).toBe("Penanda nama_asing tidak dikenal.");
      }
    });

    it("menolak template perusahaan yang belum disetujui (T-21)", () => {
      const unapproved = assertTemplateApproved({
        name: "Format Akunting",
        approved_by: null,
      });
      expect(unapproved.ok).toBe(false);

      const approved = assertTemplateApproved({
        name: "Format Akunting",
        approved_by: "user-123",
      });
      expect(approved.ok).toBe(true);
    });

    it("menyarankan pemetaan header secara deterministik", () => {
      const suggestions = suggestHeaderMappingHeuristic([
        { header: "Tanggal", colIndex: 1 },
        { header: "Nama Toko", colIndex: 2 },
        { header: "Total (Rp)", colIndex: 3 },
        { header: "Kolom Bebas", colIndex: 4 },
      ]);
      expect(suggestions).toEqual([
        { header: "Tanggal", colIndex: 1, field: "rows.date" },
        { header: "Nama Toko", colIndex: 2, field: "rows.vendor" },
        { header: "Total (Rp)", colIndex: 3, field: "rows.amount" },
        { header: "Kolom Bebas", colIndex: 4, field: null },
      ]);
    });
  });

  describe("agregasi laporan bawaan (F10)", () => {
    it("hanya menghitung nota auto_recorded/approved dan invoice approved/sent", () => {
      const dataset = buildReportDataset({
        companyName: "PT Nusantara Tour",
        period: "2026-12",
        costCenterId: "cc-trip-1",
        costCenters: COST_CENTERS,
        receipts: RECEIPTS,
        invoices: INVOICES,
      });

      expect(dataset.rows).toHaveLength(2);
      expect(dataset.summary.total_expense).toBe(685000);
      expect(dataset.summary.total_revenue).toBe(3000000);
      expect(dataset.summary.profit).toBe(2315000);
      expect(dataset.summary.cost_center_code).toBe("BALI-012");
    });

    it("menghitung pengeluaran per kategori dan laba-rugi per trip/vila", () => {
      const dataset = buildReportDataset({
        companyName: "PT Nusantara Tour",
        period: "2026-12",
        costCenters: COST_CENTERS,
        receipts: RECEIPTS,
        invoices: INVOICES,
      });

      const byCat = buildExpenseByCategory(dataset.rows);
      expect(byCat[0]).toEqual({
        category: "transport",
        receiptCount: 1,
        totalAmount: 500000,
      });

      const tripPnl = buildProfitLossByCostCenter({
        costCenters: COST_CENTERS,
        receipts: RECEIPTS,
        invoices: INVOICES,
        type: "trip",
        period: "2026-12",
      });
      expect(tripPnl).toHaveLength(1);
      expect(tripPnl[0]?.profit).toBe(3000000 - 685000);

      const villaPnl = buildProfitLossByCostCenter({
        costCenters: COST_CENTERS,
        receipts: RECEIPTS,
        invoices: INVOICES,
        type: "villa",
        period: "2026-12",
      });
      expect(villaPnl).toHaveLength(1);
      expect(villaPnl[0]?.profit).toBe(4500000 - 350000);
    });

    it("menghasilkan jurnal debit/kredit seimbang", () => {
      const journal = buildJournalEntries({
        receipts: RECEIPTS,
        invoices: INVOICES,
        period: "2026-12",
      });
      const totalDebit = journal.reduce((s, r) => s + r.debit, 0);
      const totalCredit = journal.reduce((s, r) => s + r.credit, 0);
      expect(totalDebit).toBe(totalCredit);
      expect(totalDebit).toBe(185000 + 500000 + 350000 + 3000000 + 4500000);
    });
  });
});

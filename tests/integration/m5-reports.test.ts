import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { suggestTemplateMappingWithGemini } from "@/ai/template-mapping";
import type { GenAIClientLike } from "@/ai/extract";
import {
  assertTemplateApproved,
  buildReportDataset,
  templateMappingSchema,
  type ReportCostCenterInput,
  type ReportInvoiceInput,
  type ReportReceiptInput,
  type TemplateMapping,
} from "@/domain/reports";
import {
  fillCustomXlsxTemplate,
  generateBuiltinReportCsv,
  generateBuiltinReportXlsx,
  inspectXlsxTemplate,
} from "@/lib/excel-reports";

const COST_CENTERS: ReportCostCenterInput[] = [
  { id: "cc-1", type: "trip", code: "BALI-012", name: "Bali Family Trip" },
  { id: "cc-2", type: "villa", code: "VILA-01", name: "Villa Canggu A" },
];

const RECEIPTS: ReportReceiptInput[] = [
  {
    id: "r-1",
    receipt_number: "NOTA-001",
    doc_date: "2026-12-20",
    total_amount: 185000,
    category: "konsumsi",
    coa_code: "5102",
    payment_method: "cash",
    status: "auto_recorded",
    vendor_name: "Toko Sari Rasa",
    cost_center_id: "cc-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    description: "Makan siang peserta",
  },
  {
    id: "r-2",
    receipt_number: "NOTA-002",
    doc_date: "2026-12-21",
    total_amount: 450000,
    category: "transport",
    coa_code: "5101",
    payment_method: "transfer",
    status: "approved",
    vendor_name: "=1+1",
    cost_center_id: "cc-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    description: "+SUM(A1:A5) BBM Bus",
  },
];

const INVOICES: ReportInvoiceInput[] = [
  {
    id: "inv-1",
    cost_center_id: "cc-1",
    cost_center_code: "BALI-012",
    cost_center_name: "Bali Family Trip",
    cost_center_type: "trip",
    type: "dp",
    client_name: "Keluarga Wijaya",
    amount: 2500000,
    issued_date: "2026-12-18",
    status: "approved",
    notes: "DP Trip",
  },
];

async function createPlaceholderTemplateBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Laporan");
  ws.getCell("A1").value = "Laporan {{company_name}}";
  ws.getCell("A2").value = "Periode: {{period}}";
  ws.getCell("A3").value = "Trip: {{cost_center_code}} - {{cost_center_name}}";
  ws.getCell("A4").value = "Total Pengeluaran";
  ws.getCell("B4").value = "{{total_expense}}";
  ws.getCell("B4").numFmt = "#,##0";

  ws.getRow(6).values = ["Tanggal", "No Nota", "Vendor", "Kategori", "Nominal"];
  ws.getRow(7).values = [
    "{{rows.date}}",
    "{{rows.receipt_number}}",
    "{{rows.vendor}}",
    "{{rows.category}}",
    "{{rows.amount}}",
  ];
  ws.getCell("E7").numFmt = "#,##0";
  ws.getCell("A8").value = "Catatan akhir";

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

async function createHeaderOnlyTemplateBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Rekap");
  ws.getRow(1).values = ["Tanggal", "Nama Toko", "Kategori", "Total (Rp)"];
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

async function createUnknownPlaceholderTemplateBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Salah");
  ws.getCell("A1").value = "{{kolom_pajak_tidak_ada}}";
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

describe("M5 Reports & Custom Templates Integration (T-20, T-21, T-22)", () => {
  const dataset = buildReportDataset({
    companyName: "PT Nusantara Tour",
    period: "2026-12",
    costCenterId: "cc-1",
    costCenters: COST_CENTERS,
    receipts: RECEIPTS,
    invoices: INVOICES,
  });

  it("T-20: template dengan penanda terisi benar sesuai nilai, urutan, dan format", async () => {
    const templateBuf = await createPlaceholderTemplateBuffer();
    const inspected = await inspectXlsxTemplate(templateBuf);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;

    expect(inspected.mode).toBe("placeholder");
    expect(inspected.detectedPlaceholders).toContain("company_name");
    expect(inspected.detectedPlaceholders).toContain("rows.vendor");

    const mapping: TemplateMapping = templateMappingSchema.parse({
      mode: "placeholder",
      sheetName: inspected.sheetName,
      headerRowIndex: null,
      detectedPlaceholders: inspected.detectedPlaceholders,
      columns: [],
      warnings: inspected.warnings,
    });

    const { buffer, preview } = await fillCustomXlsxTemplate({
      templateBuffer: templateBuf,
      mapping,
      dataset,
    });

    expect(preview.totalRows).toBe(2);
    expect(preview.rows).toHaveLength(2);

    const outWb = new ExcelJS.Workbook();
    await outWb.xlsx.load(toArrayBuffer(buffer));
    const ws = outWb.getWorksheet("Laporan");
    expect(ws).toBeDefined();
    if (!ws) return;

    expect(ws.getCell("A1").value).toBe("Laporan PT Nusantara Tour");
    expect(ws.getCell("A2").value).toBe("Periode: 2026-12");
    expect(ws.getCell("A3").value).toBe("Trip: BALI-012 - Bali Family Trip");
    expect(ws.getCell("B4").value).toBe(635000);
    expect(ws.getCell("B4").numFmt).toBe("#,##0");

    // Baris 7: nota pertama (2026-12-20)
    expect(ws.getCell("A7").value).toBe("2026-12-20");
    expect(ws.getCell("B7").value).toBe("NOTA-001");
    expect(ws.getCell("C7").value).toBe("Toko Sari Rasa");
    expect(ws.getCell("E7").value).toBe(185000);
    expect(ws.getCell("E7").numFmt).toBe("#,##0");

    // Baris 8: nota kedua (2026-12-21)
    expect(ws.getCell("A8").value).toBe("2026-12-21");
    expect(ws.getCell("B8").value).toBe("NOTA-002");
    expect(ws.getCell("E8").value).toBe(450000);

    // Baris footer bergeser ke baris 9
    expect(ws.getCell("A9").value).toBe("Catatan akhir");
  });

  it("menolak template dengan penanda yang tidak dikenal (DESIGN.md)", async () => {
    const badBuf = await createUnknownPlaceholderTemplateBuffer();
    const inspected = await inspectXlsxTemplate(badBuf);
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) {
      expect(inspected.error).toBe("Penanda kolom_pajak_tidak_ada tidak dikenal.");
    }
  });

  it("T-21: template tanpa penanda menghasilkan saran pemetaan AI & ditolak sebelum disetujui", async () => {
    const templateBuf = await createHeaderOnlyTemplateBuffer();
    const inspected = await inspectXlsxTemplate(templateBuf);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;

    expect(inspected.mode).toBe("header");
    expect(inspected.headerRowIndex).toBe(1);
    expect(inspected.headers.map((h) => h.header)).toEqual([
      "Tanggal",
      "Nama Toko",
      "Kategori",
      "Total (Rp)",
    ]);

    // Mock Gemini client: pastikan hanya header yang dikirim (bukan isi data nota)
    let capturedPrompt = "";
    const mockClient: GenAIClientLike = {
      models: {
        generateContent: async (params) => {
          capturedPrompt = String(params.contents);
          return {
            text: JSON.stringify([
              { header: "Tanggal", field: "rows.date" },
              { header: "Nama Toko", field: "rows.vendor" },
              { header: "Kategori", field: "rows.category" },
              { header: "Total (Rp)", field: "rows.amount" },
            ]),
          };
        },
      },
    };

    const suggestion = await suggestTemplateMappingWithGemini(
      inspected.headers,
      { client: mockClient },
    );
    expect(suggestion.source).toBe("gemini");
    expect(capturedPrompt).not.toContain("Toko Sari Rasa");
    expect(suggestion.columns.map((c) => c.field)).toEqual([
      "rows.date",
      "rows.vendor",
      "rows.category",
      "rows.amount",
    ]);

    // Sebelum disetujui -> ditolak
    const beforeApproval = assertTemplateApproved({
      name: "Format Perusahaan",
      approved_by: null,
    });
    expect(beforeApproval.ok).toBe(false);

    // Setelah disetujui -> boleh mengisi salinan workbook
    const afterApproval = assertTemplateApproved({
      name: "Format Perusahaan",
      approved_by: "user-finance-1",
    });
    expect(afterApproval.ok).toBe(true);

    const mapping: TemplateMapping = {
      mode: "header",
      sheetName: inspected.sheetName,
      headerRowIndex: inspected.headerRowIndex,
      detectedPlaceholders: [],
      columns: suggestion.columns,
      warnings: inspected.warnings,
    };

    const { buffer } = await fillCustomXlsxTemplate({
      templateBuffer: templateBuf,
      mapping,
      dataset,
    });

    const outWb = new ExcelJS.Workbook();
    await outWb.xlsx.load(toArrayBuffer(buffer));
    const ws = outWb.getWorksheet("Rekap");
    expect(ws?.getCell("A2").value).toBe("2026-12-20");
    expect(ws?.getCell("B2").value).toBe("Toko Sari Rasa");
    expect(ws?.getCell("D2").value).toBe(185000);
  });

  it("T-22: vendor bernama =1+1 diekspor sebagai teks (bukan rumus) di Excel dan CSV", async () => {
    // 1. Pada template custom (.xlsx)
    const templateBuf = await createPlaceholderTemplateBuffer();
    const inspected = await inspectXlsxTemplate(templateBuf);
    if (!inspected.ok) throw new Error(inspected.error);

    const { buffer: customBuf } = await fillCustomXlsxTemplate({
      templateBuffer: templateBuf,
      mapping: {
        mode: "placeholder",
        sheetName: inspected.sheetName,
        headerRowIndex: null,
        detectedPlaceholders: inspected.detectedPlaceholders,
        columns: [],
        warnings: inspected.warnings,
      },
      dataset,
    });

    const outWb = new ExcelJS.Workbook();
    await outWb.xlsx.load(toArrayBuffer(customBuf));
    const ws = outWb.getWorksheet("Laporan");
    const vendorCell = ws?.getCell("C8");
    expect(typeof vendorCell?.value).toBe("string");
    expect(vendorCell?.formula).toBeUndefined();
    expect(vendorCell?.value).toBe("'=1+1");

    // 2. Pada template bawaan (.xlsx dan .csv)
    const builtinXlsx = await generateBuiltinReportXlsx({
      reportType: "expense_by_category",
      dataset,
      costCenters: COST_CENTERS,
      receipts: RECEIPTS,
      invoices: INVOICES,
      period: "2026-12",
      costCenterId: "cc-1",
    });

    const builtinWb = new ExcelJS.Workbook();
    await builtinWb.xlsx.load(toArrayBuffer(builtinXlsx));
    const detailSheet = builtinWb.getWorksheet("Rincian Nota");
    const builtinVendorCell = detailSheet?.getCell("C3");
    expect(typeof builtinVendorCell?.value).toBe("string");
    expect(builtinVendorCell?.formula).toBeUndefined();
    expect(builtinVendorCell?.value).toBe("'=1+1");

    const journalCsv = generateBuiltinReportCsv({
      reportType: "journal_csv",
      dataset,
      costCenters: COST_CENTERS,
      receipts: RECEIPTS,
      invoices: INVOICES,
      period: "2026-12",
      costCenterId: "cc-1",
    });
    expect(journalCsv).toContain("'=1+1 - transport");
  });
});

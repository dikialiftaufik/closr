import ExcelJS from "exceljs";
import {
  BUILTIN_REPORT_META,
  ROW_FIELD_SET,
  SUMMARY_FIELD_SET,
  buildExpenseByCategory,
  buildJournalEntries,
  buildProfitLossByCostCenter,
  extractPlaceholdersFromText,
  resolveRowFieldValue,
  resolveSummaryFieldValue,
  sanitizeSpreadsheetCell,
  sanitizeSpreadsheetText,
  serializeCsvSafe,
  validateTemplatePlaceholders,
  type BuiltinReportType,
  type ReportCostCenterInput,
  type ReportDataset,
  type ReportInvoiceInput,
  type ReportReceiptInput,
  type ReportSummary,
  type RowField,
  type SummaryField,
  type TemplateMapping,
} from "@/domain/reports";

export const DEFAULT_TEMPLATE_WARNING =
  "Makro, pivot table, dan grafik mungkin tidak terbawa saat file diisi ulang.";

export interface TemplateInspectionResult {
  ok: true;
  mode: "placeholder" | "header";
  sheetName: string;
  headerRowIndex: number | null;
  detectedPlaceholders: string[];
  headers: Array<{ header: string; colIndex: number }>;
  warnings: string[];
}

export interface TemplateInspectionError {
  ok: false;
  error: string;
}

export interface ReportPreviewTable {
  headers: string[];
  rows: Array<Array<string | number>>;
  totalRows: number;
  summary: ReportSummary;
  warnings: string[];
}

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

function readCellAsPlainText(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("");
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text;
    }
    if ("result" in value && value.result !== undefined && value.result !== null) {
      return String(value.result);
    }
  }
  return "";
}

/**
 * Inspeksi file .xlsx template perusahaan:
 * - Cek apakah terdapat penanda `{{field}}` (mode placeholder)
 * - Validasi seluruh penanda; jika ada yang tak dikenal, kembalikan "Penanda {nama} tidak dikenal."
 * - Jika tidak ada penanda, ambil baris header pertama yang tidak kosong pada sheet pertama (mode header).
 */
export async function inspectXlsxTemplate(
  buffer: Buffer,
): Promise<TemplateInspectionResult | TemplateInspectionError> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(toArrayBuffer(buffer));
  } catch {
    return {
      ok: false,
      error: "File tidak dapat dibaca sebagai workbook Excel (.xlsx) yang valid.",
    };
  }

  const firstSheet = workbook.worksheets[0];
  if (!firstSheet) {
    return {
      ok: false,
      error: "File Excel tidak memiliki lembar kerja (worksheet).",
    };
  }

  const allPlaceholders = new Set<string>();
  workbook.worksheets.forEach((sheet) => {
    sheet.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        const text = readCellAsPlainText(cell);
        if (text.includes("{{")) {
          for (const name of extractPlaceholdersFromText(text)) {
            allPlaceholders.add(name);
          }
        }
      });
    });
  });

  if (allPlaceholders.size > 0) {
    const placeholderList = Array.from(allPlaceholders);
    const validation = validateTemplatePlaceholders(placeholderList);
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    return {
      ok: true,
      mode: "placeholder",
      sheetName: firstSheet.name,
      headerRowIndex: null,
      detectedPlaceholders: placeholderList,
      headers: [],
      warnings: [DEFAULT_TEMPLATE_WARNING],
    };
  }

  // Mode header: ambil baris pertama dengan minimal 1 sel teks
  let headerRowIndex: number | null = null;
  const headers: Array<{ header: string; colIndex: number }> = [];

  firstSheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (headerRowIndex !== null) return;
    const rowCells: Array<{ header: string; colIndex: number }> = [];
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = readCellAsPlainText(cell).trim();
      if (text.length > 0) {
        rowCells.push({ header: text, colIndex: colNumber });
      }
    });
    if (rowCells.length >= 2) {
      headerRowIndex = rowNumber;
      headers.push(...rowCells);
    }
  });

  // Jika tidak ditemukan baris >= 2 kolom, coba baris pertama yang punya 1 kolom
  if (headerRowIndex === null) {
    firstSheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (headerRowIndex !== null) return;
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const text = readCellAsPlainText(cell).trim();
        if (text.length > 0) {
          headers.push({ header: text, colIndex: colNumber });
        }
      });
      if (headers.length > 0) {
        headerRowIndex = rowNumber;
      }
    });
  }

  if (headerRowIndex === null || headers.length === 0) {
    return {
      ok: false,
      error: "Header kolom tidak ditemukan pada lembar kerja pertama.",
    };
  }

  return {
    ok: true,
    mode: "header",
    sheetName: firstSheet.name,
    headerRowIndex,
    detectedPlaceholders: [],
    headers,
    warnings: [DEFAULT_TEMPLATE_WARNING],
  };
}

function replaceTextPlaceholders(
  rawText: string,
  resolver: (fieldName: string) => string | number | undefined,
): string | number {
  const exactMatch = rawText.trim().match(/^\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}$/);
  if (exactMatch?.[1]) {
    const resolved = resolver(exactMatch[1]);
    if (resolved !== undefined) {
      return sanitizeSpreadsheetCell(resolved);
    }
  }

  const replaced = rawText.replace(
    /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g,
    (full, name: string) => {
      const resolved = resolver(name);
      return resolved !== undefined ? String(resolved) : full;
    },
  );
  return sanitizeSpreadsheetText(replaced);
}

function cloneCellStyle(style: Partial<ExcelJS.Style>): Partial<ExcelJS.Style> {
  return JSON.parse(JSON.stringify(style ?? {})) as Partial<ExcelJS.Style>;
}

/**
 * Mengisi salinan file .xlsx template perusahaan berdasarkan mapping yang sudah disetujui.
 * Mengembalikan buffer .xlsx hasil pengisian dan pratinjau maksimal 10 baris.
 */
export async function fillCustomXlsxTemplate(params: {
  templateBuffer: Buffer;
  mapping: TemplateMapping;
  dataset: ReportDataset;
}): Promise<{ buffer: Buffer; preview: ReportPreviewTable }> {
  const { templateBuffer, mapping, dataset } = params;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toArrayBuffer(templateBuffer));

  const previewHeaders: string[] = [];
  const previewRows: Array<Array<string | number>> = [];

  if (mapping.mode === "placeholder") {
    for (const sheet of workbook.worksheets) {
      let repeatRowIndex: number | null = null;
      const repeatCells: Array<{
        colNumber: number;
        templateText: string;
        style: Partial<ExcelJS.Style>;
      }> = [];

      // Cari baris yang mengandung {{rows.*}}
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (repeatRowIndex !== null) return;
        let hasRowPlaceholder = false;
        row.eachCell({ includeEmpty: false }, (cell) => {
          const text = readCellAsPlainText(cell);
          const names = extractPlaceholdersFromText(text);
          if (names.some((n) => ROW_FIELD_SET.has(n))) {
            hasRowPlaceholder = true;
          }
        });

        if (hasRowPlaceholder) {
          repeatRowIndex = rowNumber;
          row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
            repeatCells.push({
              colNumber,
              templateText: readCellAsPlainText(cell),
              style: cloneCellStyle(cell.style),
            });
          });
        }
      });

      // Isi penanda ringkasan di luar baris berulang
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (rowNumber === repeatRowIndex) return;
        row.eachCell({ includeEmpty: false }, (cell) => {
          const text = readCellAsPlainText(cell);
          if (!text.includes("{{")) return;
          const names = extractPlaceholdersFromText(text);
          const check = validateTemplatePlaceholders(names);
          if (!check.ok) {
            throw new Error(check.error);
          }
          cell.value = replaceTextPlaceholders(text, (name) =>
            SUMMARY_FIELD_SET.has(name)
              ? resolveSummaryFieldValue(dataset.summary, name as SummaryField)
              : undefined,
          );
        });
      });

      // Ulangi baris {{rows.*}}
      if (repeatRowIndex !== null && repeatCells.length > 0) {
        // Ambil label header dari baris di atas baris berulang jika ada (untuk pratinjau)
        if (previewHeaders.length === 0) {
          const headerRow =
            repeatRowIndex > 1 ? sheet.getRow(repeatRowIndex - 1) : null;
          for (const rc of repeatCells) {
            const label = headerRow
              ? readCellAsPlainText(headerRow.getCell(rc.colNumber)).trim()
              : "";
            previewHeaders.push(label || rc.templateText);
          }
        }

        if (dataset.rows.length === 0) {
          const row = sheet.getRow(repeatRowIndex);
          for (const rc of repeatCells) {
            row.getCell(rc.colNumber).value = "";
          }
        } else {
          if (dataset.rows.length > 1) {
            const extraRows = Array.from(
              { length: dataset.rows.length - 1 },
              () => [],
            );
            sheet.spliceRows(repeatRowIndex + 1, 0, ...extraRows);
          }

          dataset.rows.forEach((dataRow, idx) => {
            const targetRow = sheet.getRow(repeatRowIndex! + idx);
            const previewRowValues: Array<string | number> = [];

            for (const rc of repeatCells) {
              const cell = targetRow.getCell(rc.colNumber);
              cell.style = cloneCellStyle(rc.style);
              const val = replaceTextPlaceholders(rc.templateText, (name) => {
                if (ROW_FIELD_SET.has(name)) {
                  return resolveRowFieldValue(dataRow, name as RowField);
                }
                if (SUMMARY_FIELD_SET.has(name)) {
                  return resolveSummaryFieldValue(
                    dataset.summary,
                    name as SummaryField,
                  );
                }
                return undefined;
              });
              cell.value = val;
              previewRowValues.push(val);
            }

            if (previewRows.length < 10) {
              previewRows.push(previewRowValues);
            }
          });
        }
      }
    }
  } else {
    // Mode header: tulis baris data mulai headerRowIndex + 1 sesuai kolom yang dipetakan
    const sheet =
      workbook.getWorksheet(mapping.sheetName) ?? workbook.worksheets[0];
    if (!sheet) {
      throw new Error("Lembar kerja template tidak ditemukan.");
    }

    const startRow = (mapping.headerRowIndex ?? 1) + 1;
    const mappedColumns = mapping.columns.filter(
      (c): c is typeof c & { field: NonNullable<typeof c.field> } =>
        c.field !== null,
    );

    for (const col of mappedColumns) {
      previewHeaders.push(col.header);
    }

    dataset.rows.forEach((dataRow, idx) => {
      const targetRow = sheet.getRow(startRow + idx);
      const previewRowValues: Array<string | number> = [];

      mappedColumns.forEach((col, colPos) => {
        const colIndex = col.colIndex ?? colPos + 1;
        const field = col.field;
        const rawVal = ROW_FIELD_SET.has(field)
          ? resolveRowFieldValue(dataRow, field as RowField)
          : resolveSummaryFieldValue(dataset.summary, field as SummaryField);
        const safeVal = sanitizeSpreadsheetCell(rawVal);

        const cell = targetRow.getCell(colIndex);
        cell.value = safeVal;
        if (field === "rows.amount" && typeof safeVal === "number") {
          cell.numFmt = "#,##0";
        }
        previewRowValues.push(safeVal);
      });

      if (previewRows.length < 10) {
        previewRows.push(previewRowValues);
      }
    });
  }

  const out = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(out),
    preview: {
      headers: previewHeaders,
      rows: previewRows,
      totalRows: dataset.rows.length,
      summary: dataset.summary,
      warnings: mapping.warnings ?? [DEFAULT_TEMPLATE_WARNING],
    },
  };
}

/**
 * Susun tabel pratinjau + isi laporan untuk 4 template bawaan (F10).
 */
export function buildBuiltinReportTable(params: {
  reportType: BuiltinReportType;
  dataset: ReportDataset;
  costCenters: ReportCostCenterInput[];
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
  period?: string | null;
  costCenterId?: string | null;
}): {
  title: string;
  headers: string[];
  allRows: Array<Array<string | number>>;
  preview: ReportPreviewTable;
} {
  const {
    reportType,
    dataset,
    costCenters,
    receipts,
    invoices,
    period,
    costCenterId,
  } = params;
  const meta = BUILTIN_REPORT_META[reportType];

  let headers: string[] = [];
  let allRows: Array<Array<string | number>> = [];

  if (reportType === "expense_by_category") {
    const byCat = buildExpenseByCategory(dataset.rows);
    headers = ["Kategori", "Jumlah Nota", "Total Pengeluaran (Rp)"];
    allRows = byCat.map((item) => [
      sanitizeSpreadsheetText(item.category),
      item.receiptCount,
      item.totalAmount,
    ]);
  } else if (reportType === "pnl_trip" || reportType === "pnl_villa") {
    const type = reportType === "pnl_trip" ? "trip" : "villa";
    const items = buildProfitLossByCostCenter({
      costCenters,
      receipts,
      invoices,
      type,
      period,
      costCenterId,
    });
    headers = [
      "Kode",
      type === "trip" ? "Nama Trip" : "Nama Unit Vila",
      "Pendapatan (Rp)",
      "Pengeluaran (Rp)",
      "Laba / Rugi Draf (Rp)",
    ];
    allRows = items.map((item) => [
      sanitizeSpreadsheetText(item.code),
      sanitizeSpreadsheetText(item.name),
      item.revenue,
      item.expense,
      item.profit,
    ]);
  } else {
    const entries = buildJournalEntries({
      receipts,
      invoices,
      period,
      costCenterId,
    });
    headers = [
      "Tanggal",
      "Referensi",
      "Kode Trip/Vila",
      "Kode Akun (COA)",
      "Keterangan",
      "Debit (Rp)",
      "Kredit (Rp)",
    ];
    allRows = entries.map((entry) => [
      sanitizeSpreadsheetText(entry.date),
      sanitizeSpreadsheetText(entry.reference),
      sanitizeSpreadsheetText(entry.cost_center_code),
      sanitizeSpreadsheetText(entry.coa_code),
      sanitizeSpreadsheetText(entry.description),
      entry.debit,
      entry.credit,
    ]);
  }

  return {
    title: meta.title,
    headers,
    allRows,
    preview: {
      headers,
      rows: allRows.slice(0, 10),
      totalRows: allRows.length,
      summary: dataset.summary,
      warnings: [],
    },
  };
}

/**
 * Hasilkan file Excel (.xlsx) untuk 4 template bawaan (F10).
 */
export async function generateBuiltinReportXlsx(params: {
  reportType: BuiltinReportType;
  dataset: ReportDataset;
  costCenters: ReportCostCenterInput[];
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
  period?: string | null;
  costCenterId?: string | null;
}): Promise<Buffer> {
  const { title, headers, allRows } = buildBuiltinReportTable(params);
  const { dataset, reportType } = params;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Closr";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(title.slice(0, 31));
  sheet.addRow([sanitizeSpreadsheetText(title)]);
  sheet.getRow(1).font = { bold: true, size: 14 };

  sheet.addRow(["Perusahaan", sanitizeSpreadsheetText(dataset.summary.company_name)]);
  sheet.addRow(["Periode", sanitizeSpreadsheetText(dataset.summary.period)]);
  sheet.addRow([
    "Trip / Vila",
    sanitizeSpreadsheetText(
      `${dataset.summary.cost_center_code} - ${dataset.summary.cost_center_name}`,
    ),
  ]);
  sheet.addRow([]);

  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };
  });

  for (const rowValues of allRows) {
    const added = sheet.addRow(rowValues);
    added.eachCell((cell) => {
      if (typeof cell.value === "number") {
        cell.numFmt = "#,##0";
      }
    });
  }

  // Untuk Pengeluaran per Kategori, sertakan sheet kedua berisi rincian nota
  if (reportType === "expense_by_category") {
    const detailSheet = workbook.addWorksheet("Rincian Nota");
    const detailHeaders = [
      "Tanggal",
      "Nomor Nota",
      "Vendor",
      "Deskripsi",
      "Kategori",
      "Kode Akun",
      "Nominal (Rp)",
      "Metode Bayar",
      "Status",
    ];
    const detailHeaderRow = detailSheet.addRow(detailHeaders);
    detailHeaderRow.font = { bold: true };

    for (const r of dataset.rows) {
      const added = detailSheet.addRow([
        sanitizeSpreadsheetText(r.date),
        sanitizeSpreadsheetText(r.receipt_number),
        sanitizeSpreadsheetText(r.vendor),
        sanitizeSpreadsheetText(r.description),
        sanitizeSpreadsheetText(r.category),
        sanitizeSpreadsheetText(r.coa_code),
        r.amount,
        sanitizeSpreadsheetText(r.payment_method),
        sanitizeSpreadsheetText(r.status),
      ]);
      added.getCell(7).numFmt = "#,##0";
    }
  }

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * Hasilkan file CSV aman untuk 4 template bawaan (F10).
 */
export function generateBuiltinReportCsv(params: {
  reportType: BuiltinReportType;
  dataset: ReportDataset;
  costCenters: ReportCostCenterInput[];
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
  period?: string | null;
  costCenterId?: string | null;
}): string {
  const { headers, allRows } = buildBuiltinReportTable(params);
  return serializeCsvSafe(headers, allRows);
}

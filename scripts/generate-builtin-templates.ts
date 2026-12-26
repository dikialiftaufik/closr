import path from "node:path";
import ExcelJS from "exceljs";

async function main() {
  const dir = path.join(process.cwd(), "templates", "builtin");

  const wb1 = new ExcelJS.Workbook();
  const ws1 = wb1.addWorksheet("Laporan Trip");
  ws1.getCell("A1").value = "Laporan Pengeluaran - {{company_name}}";
  ws1.getCell("A1").font = { bold: true, size: 14 };
  ws1.getCell("A2").value = "Periode: {{period}}";
  ws1.getCell("A3").value =
    "Trip / Vila: {{cost_center_code}} - {{cost_center_name}}";
  ws1.getCell("A4").value = "Total Pendapatan";
  ws1.getCell("B4").value = "{{total_revenue}}";
  ws1.getCell("B4").numFmt = "#,##0";
  ws1.getCell("A5").value = "Total Pengeluaran";
  ws1.getCell("B5").value = "{{total_expense}}";
  ws1.getCell("B5").numFmt = "#,##0";
  ws1.getCell("A6").value = "Laba / Rugi (Draf)";
  ws1.getCell("B6").value = "{{profit}}";
  ws1.getCell("B6").numFmt = "#,##0";
  ws1.getRow(8).values = [
    "Tanggal",
    "No Nota",
    "Vendor",
    "Kategori",
    "Kode Akun",
    "Nominal (Rp)",
    "Metode",
    "Status",
  ];
  ws1.getRow(8).font = { bold: true };
  ws1.getRow(9).values = [
    "{{rows.date}}",
    "{{rows.receipt_number}}",
    "{{rows.vendor}}",
    "{{rows.category}}",
    "{{rows.coa_code}}",
    "{{rows.amount}}",
    "{{rows.payment_method}}",
    "{{rows.status}}",
  ];
  ws1.getCell("F9").numFmt = "#,##0";
  await wb1.xlsx.writeFile(path.join(dir, "contoh-template-penanda.xlsx"));

  const wb2 = new ExcelJS.Workbook();
  const ws2 = wb2.addWorksheet("Rekap Biaya");
  ws2.getRow(1).values = [
    "Tanggal",
    "No. Nota",
    "Nama Toko",
    "Keterangan",
    "Kategori",
    "Total (Rp)",
    "Metode Bayar",
  ];
  ws2.getRow(1).font = { bold: true };
  await wb2.xlsx.writeFile(path.join(dir, "contoh-template-header.xlsx"));
  console.log("Generated builtin templates OK");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

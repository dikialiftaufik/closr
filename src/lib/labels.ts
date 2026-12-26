export const AUDIT_ACTION_LABELS: Record<string, string> = {
  extract_complete: "Ekstraksi & audit awal",
  clarify: "Klarifikasi staf",
  extraction_failed: "Ekstraksi gagal",
  reject_non_receipt: "Ditolak (bukan nota)",
  request_retake: "Minta foto ulang",
  edit_receipt: "Koreksi data nota",
  decision_approve: "Setujui nota",
  decision_reject: "Tolak nota",
  decision_request_revision: "Minta revisi nota",
  decision_reopen: "Buka ulang nota",
  escalate_stale_clarification: "Eskalasi otomatis (>24 jam)",
  create_budget: "Tambah anggaran",
  update_budget: "Ubah nominal anggaran",
  create_invoice: "Catat invoice",
  approve_invoice: "Setujui invoice",
  send_invoice: "Tandai invoice terkirim",
  import_bank_csv: "Impor mutasi CSV",
  confirm_reconciliation_match: "Konfirmasi pasangan rekonsiliasi",
  unmatch_reconciliation: "Batalkan pasangan rekonsiliasi",
  mark_receipt_cash: "Tandai nota sebagai tunai",
  upload_report_template: "Unggah template laporan",
  approve_report_template: "Setujui pemetaan template",
  export_report: "Unduh laporan",
  download_invoice_pdf: "Unduh PDF invoice",
  close_period: "Tutup periode bulanan",
  upsert_staff: "Kelola data staf lapangan",
  create_cost_center: "Tambah trip/vila",
  upsert_reference_price: "Kelola harga acuan",
  update_audit_thresholds: "Ubah ambang audit",
};

export const RECEIPT_SOURCE_LABELS: Record<string, string> = {
  whatsapp_image: "Foto / Dokumen Chat",
  whatsapp_audio: "Pesan Suara (Voice Note)",
  whatsapp_text: "Catatan Teks (Tanpa Foto)",
  telegram_image: "Foto / Dokumen Chat",
  telegram_audio: "Pesan Suara (Voice Note)",
  telegram_text: "Catatan Teks (Tanpa Foto)",
  manual: "Input Manual",
};

export const INVOICE_TYPE_LABELS: Record<"dp" | "settlement" | "addon", string> = {
  dp: "DP (Uang Muka)",
  settlement: "Pelunasan",
  addon: "Add-on / Tambahan",
};

export const INVOICE_STATUS_LABELS: Record<
  "draft" | "approved" | "sent",
  string
> = {
  draft: "Draf",
  approved: "Disetujui",
  sent: "Terkirim",
};

export const PAYMENT_METHOD_LABELS: Record<
  "cash" | "transfer" | "card" | "ewallet" | "other",
  string
> = {
  cash: "Tunai",
  transfer: "Transfer Bank",
  card: "Kartu",
  ewallet: "E-Wallet",
  other: "Lainnya",
};

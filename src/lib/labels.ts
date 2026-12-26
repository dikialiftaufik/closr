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

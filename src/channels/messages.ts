import { formatDateId, formatRupiah } from "@/lib/format";
import type { ReceiptStatus } from "@/domain/receipt-status";

const STAFF_SAFE_STATUS_LABELS: Record<ReceiptStatus, string> = {
  received: "Diterima",
  extracting: "Sedang dibaca",
  auto_recorded: "✅ Tercatat",
  needs_clarification: "⏳ Perlu dilengkapi",
  needs_review: "🔎 Sedang dicek tim keuangan",
  approved: "✅ Disetujui",
  rejected: "❌ Ditolak",
  revision_requested: "✏️ Perlu revisi",
  failed: "⚠️ Belum berhasil kebaca",
};

export const BOT_MESSAGES = {
  firstGreeting: [
    "Halo! Ini Closr 👋",
    "Asisten pencatatan nota buat tour operator dan pengelola vila. Kirim aja foto nota (JPG/JPEG/PNG/WEBP) atau file PDF ke sini, jangan lupa kasih kode trip/vila di caption (contoh: BALI-012).",
    "",
    "Info dari file yang dikirim bakal diproses dan disimpan perusahaan buat pencatatan keuangan.",
    "",
    "Perintah yang bisa dipakai sekarang:",
    "/start - tampilkan panduan & daftar perintah",
    "/help - bantuan cepat cara kirim nota",
    "/trip - lihat daftar kode trip/vila yang aktif",
    "/status - cek status 5 nota terakhir yang dikirim",
    "/tips - tips foto nota biar langsung kebaca",
    "",
    "Kirim Nota & Klarifikasi",
    "• Kirim foto atau dokumen PDF nota + caption kode trip/vila",
    "• Kalau bot nanya tanggal atau kode trip/vila, cukup balas chat ini",
    "",
    "Segera Hadir (M4–M6)",
    "/summary - ringkasan pengeluaran & daftar periksa - coming soon",
    "/invoice - cek status invoice trip/vila - coming soon",
    "/voice - catat pengeluaran lewat voice note atau teks - coming soon",
    "/report - info laporan & template perusahaan - coming soon",
    "/close - cek status tutup periode bulanan - coming soon",
  ].join("\n"),
  photoTips: [
    "📸 Tips kirim nota biar langsung kebaca:",
    "1. Pastikan seluruh nota kelihatan dari atas sampai total bawah.",
    "2. Foto di tempat terang dan nggak miring/blur.",
    "3. Tulis kode trip/vila di caption (contoh: BALI-012). Cek kode aktif lewat /trip.",
    "4. Kalau punya nota digital, bisa langsung kirim file PDF (maks. 10 MB).",
  ].join("\n"),
  activeCostCenters: (
    items: Array<{ code: string; name: string; type: "trip" | "villa" }>,
  ) => {
    if (items.length === 0) {
      return "Belum ada trip atau vila yang aktif saat ini. Coba hubungi admin perusahaan ya.";
    }
    const lines = items.map(
      (cc) => `• ${cc.code} — ${cc.name} (${cc.type === "villa" ? "Vila" : "Trip"})`,
    );
    return [
      "📍 Daftar kode trip/vila yang aktif:",
      ...lines,
      "",
      "Tulis salah satu kode di atas pada caption saat kirim nota ya.",
    ].join("\n");
  },
  recentReceiptStatus: (
    items: Array<{
      docDate: string | null;
      totalAmount: number | null;
      status: ReceiptStatus;
    }>,
  ) => {
    if (items.length === 0) {
      return "Kamu belum pernah kirim nota nih. Kirim foto atau PDF nota pertamamu kapan aja ya!";
    }
    const lines = items.map((item, idx) => {
      const datePart = item.docDate ? formatDateId(item.docDate) : "Tanggal -";
      const amountPart =
        item.totalAmount !== null ? formatRupiah(item.totalAmount) : "Nominal -";
      return `${idx + 1}. ${datePart} · ${amountPart} — ${STAFF_SAFE_STATUS_LABELS[item.status]}`;
    });
    return ["🧾 Status nota terakhirmu:", ...lines].join("\n");
  },
  comingSoon: (command: string, description: string) =>
    `Perintah ${command} (${description}) masih coming soon ya. Nanti bakal langsung aktif begitu pembaruan tahap berikutnya dirilis! Ketik /start untuk lihat perintah yang sudah siap dipakai.`,
  unregisteredSender:
    "Nomor atau akun ini belum terdaftar nih. Coba hubungi admin perusahaan ya.",
  notAReceipt:
    "Kayaknya ini bukan foto nota deh. Coba kirim foto nota atau kuitansi ya.",
  retakePhoto:
    "Fotonya masih belum kebaca nih. Tolong foto ulang ya: pastikan seluruh nota kelihatan, nggak miring, dan cahayanya cukup terang.",
  missingDate:
    "Notanya udah masuk, tapi tanggalnya nggak kebaca. Balas chat ini pakai tanggal notanya ya, contoh: 23/12.",
  failedProcessing:
    "Notanya udah masuk, tapi belum berhasil kebaca. Tim keuangan nanti bantu proses ulang ya.",
  unsupportedFile:
    "Format atau ukuran filenya nggak cocok nih. Kirim foto JPG, JPEG, PNG, WEBP, atau file PDF maksimal 10 MB ya.",
  costCenterNotFound: (code: string) =>
    `Kode trip/vila "${code}" nggak ketemu. Coba balas pakai kode trip/vila yang aktif ya.`,
  missingCostCenter: (amount: number | null) =>
    `Nota ${amount !== null ? formatRupiah(amount) : "ini"} buat trip/vila yang mana ya? Balas pakai kodenya.`,
  recordedGreen: (input: {
    vendorName: string | null;
    docDate: string | null;
    totalAmount: number;
    costCenterLabel: string;
  }) => {
    const vendor = input.vendorName?.trim() || "Vendor tidak tertulis";
    const datePart = input.docDate ? formatDateId(input.docDate) : "Tanggal -";
    return `✅ Tercatat\n${vendor} · ${datePart} · ${formatRupiah(input.totalAmount)}\n${input.costCenterLabel}`;
  },
  heldForReview: (totalAmount: number | null) =>
    `Nota ${totalAmount !== null ? formatRupiah(totalAmount) : "ini"} udah diterima dan lagi dicek tim keuangan. Nggak usah dikirim ulang ya.`,
  decisionApproved: (totalAmount: number | null) =>
    `Nota ${totalAmount !== null ? formatRupiah(totalAmount) : "ini"} udah disetujui ya.`,
  decisionRevision: (totalAmount: number | null, reason: string) =>
    `Nota ${totalAmount !== null ? formatRupiah(totalAmount) : "ini"} perlu revisi nih: ${reason}.`,
} as const;

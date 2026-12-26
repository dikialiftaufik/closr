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
    "Asisten pencatatan nota buat tour operator dan pengelola vila. Kirim foto nota (JPG/JPEG/PNG/WEBP), dokumen PDF, pesan suara (voice note), atau catatan teks ke sini. Jangan lupa tulis kode trip/vila (contoh: BALI-012).",
    "",
    "Info dari file, audio, atau teks yang dikirim bakal diproses dan disimpan perusahaan buat pencatatan keuangan.",
    "",
    "Perintah yang bisa dipakai:",
    "/start - tampilkan panduan & daftar perintah",
    "/help - bantuan cepat cara kirim nota",
    "/trip - lihat daftar kode trip/vila yang aktif",
    "/status - cek status 5 nota terakhir yang dikirim",
    "/voice - catat pengeluaran lewat voice note atau teks",
    "/tips - tips foto nota biar langsung kebaca",
    "",
    "Cara Kirim Bukti:",
    "• Foto / PDF nota + caption kode trip/vila (contoh: BALI-012)",
    "• Voice note (OGG) atau ketik langsung, misal: /voice Bensin 150rb di SPBU Kuta BALI-012",
    "• Kalau bot nanya tanggal atau kode trip/vila, cukup balas chat ini",
  ].join("\n"),
  voiceGuide: [
    "🎙️ Cara catat pengeluaran lewat voice note atau teks:",
    "1. Kirim langsung pesan suara (voice note) menyebutkan nama tempat, barang, nominal, dan kode trip/vila.",
    "2. Atau ketik langsung, contoh:",
    "   /voice Beli bensin 150rb di SPBU Kuta BALI-012",
    "",
    "Catatan tanpa foto nota tetap tercatat, dan otomatis masuk antrean pengecekan tim keuangan ya.",
  ].join("\n"),
  dashboardOnlyCommand: (command: string) =>
    `Fitur ${command} dikelola oleh tim keuangan dan pemilik usaha lewat dashboard web Closr ya. Ketik /start untuk lihat perintah staf lapangan.`,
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
    "Format atau ukuran filenya nggak cocok nih. Kirim foto JPG, JPEG, PNG, WEBP, file PDF, atau pesan suara OGG maksimal 10 MB ya.",
  unreadableAudioOrText:
    "Nominal pengeluarannya belum ketangkap nih. Coba kirim ulang voice note atau teks yang jelas menyebut nominal dan tempat belanjanya ya.",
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

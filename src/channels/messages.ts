import { formatDateId, formatRupiah } from "@/lib/format";

export const BOT_MESSAGES = {
  firstGreeting:
    "Halo! Ini Closr 👋 Kirim aja foto nota ke sini ya, jangan lupa kasih kode trip/vila di caption (contoh: BALI-012). Info dari fotonya bakal diproses dan disimpan perusahaan buat pencatatan keuangan.",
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
    "Format atau ukuran filenya nggak cocok nih. Kirim foto JPG, PNG, atau WEBP maksimal 10 MB ya.",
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
} as const;

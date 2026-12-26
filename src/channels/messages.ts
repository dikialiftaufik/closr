import { formatDateId, formatRupiah } from "@/lib/format";

export const BOT_MESSAGES = {
  firstGreeting:
    "Halo, ini Closr. Kirim foto nota dengan kode trip/vila di keterangan, contoh: BALI-012. Data di foto akan diproses dan disimpan oleh perusahaan Anda untuk pencatatan keuangan.",
  unregisteredSender:
    "Nomor ini belum terdaftar. Hubungi admin perusahaan Anda.",
  notAReceipt:
    "File ini tidak terlihat seperti nota. Kirim foto nota atau kuitansi.",
  retakePhoto:
    "Fotonya belum bisa dibaca. Mohon foto ulang: seluruh nota terlihat, tidak miring, dan cukup terang.",
  missingDate:
    "Nota sudah masuk, tetapi tanggalnya tidak terbaca. Balas dengan tanggal nota, contoh: 23/12.",
  failedProcessing:
    "Nota sudah diterima tetapi belum berhasil dibaca. Tim keuangan bisa memprosesnya ulang.",
  unsupportedFile:
    "Format atau ukuran file tidak didukung. Kirim foto JPG, PNG, atau WEBP maksimal 10 MB.",
  costCenterNotFound: (code: string) =>
    `Kode trip/vila "${code}" tidak ditemukan. Balas dengan kode trip/vila yang aktif.`,
  missingCostCenter: (amount: number | null) =>
    `Nota ${amount !== null ? formatRupiah(amount) : "ini"} untuk trip/vila mana? Balas dengan kodenya.`,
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
    `Nota ${totalAmount !== null ? formatRupiah(totalAmount) : "ini"} sudah diterima dan sedang ditinjau tim keuangan. Tidak perlu dikirim ulang.`,
} as const;

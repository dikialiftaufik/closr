import { formatDateId, formatRupiah } from "@/lib/format";
import type { ReceiptStatus } from "@/domain/receipt-status";

export interface BotCostCenterItem {
  id?: string;
  code: string;
  name: string;
  type: "trip" | "villa";
}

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

export function extractFirstName(fullName?: string | null): string {
  const trimmed = (fullName ?? "").trim();
  if (!trimmed) return "";
  return trimmed.split(/\s+/)[0] ?? "";
}

function formatCostCenterBullets(
  items: BotCostCenterItem[],
  assignedCostCenterId?: string | null,
): string[] {
  return items.map((cc) => {
    const kind = cc.type === "villa" ? "Vila" : "Trip";
    const isAssigned =
      Boolean(assignedCostCenterId) && cc.id === assignedCostCenterId;
    const suffix = isAssigned ? " · penugasan aktifmu" : "";
    return `• ${cc.code} — ${cc.name} (${kind}${suffix})`;
  });
}

function formatQuickCodeHint(items?: BotCostCenterItem[]): string {
  if (!items || items.length === 0) {
    return "Ketik /trip untuk lihat daftar kode yang aktif ya.";
  }
  const codes = items.slice(0, 6).map((c) => c.code);
  const more = items.length > 6 ? " (atau ketik /trip)" : "";
  return `Kode aktif saat ini: ${codes.join(", ")}${more}.`;
}

export const BOT_MESSAGES = {
  /**
   * Pesan sambutan pertama (/start atau sapaan perdana UU PDP).
   * Langsung menampilkan kode trip/vila aktif agar pengguna baru tidak bingung saat mengisi caption.
   */
  welcome: (input?: {
    staffName?: string | null;
    activeCostCenters?: BotCostCenterItem[];
    assignedCostCenterId?: string | null;
    includePrivacyNotice?: boolean;
  }) => {
    const firstName = extractFirstName(input?.staffName);
    const greeting = firstName ? `Halo ${firstName}! 👋` : "Halo! 👋";
    const activeList = input?.activeCostCenters ?? [];
    const assigned = activeList.find(
      (cc) =>
        Boolean(input?.assignedCostCenterId) &&
        cc.id === input?.assignedCostCenterId,
    );

    const lines: string[] = [
      `${greeting} Saya asisten pencatatan nota Closr yang siap bantu nyatet pengeluaran operasionalmu biar nggak tercecer.`,
      "",
      "Kamu bisa langsung kirim foto nota, file PDF, voice note, atau ketik pengeluaranmu ke chat ini ya.",
    ];

    if (activeList.length > 0) {
      const sampleCode = assigned?.code ?? activeList[0]!.code;
      lines.push(
        "",
        "📍 Trip/vila yang lagi aktif sekarang:",
        ...formatCostCenterBullets(activeList.slice(0, 6), input?.assignedCostCenterId),
      );
      if (activeList.length > 6) {
        lines.push(`…dan ${activeList.length - 6} lainnya (ketik /trip untuk daftar lengkap).`);
      }
      lines.push(
        "",
        assigned
          ? `Tulis kodenya di caption ya (contoh: ${sampleCode}). Kalau nggak ditulis, otomatis masuk ke penugasan aktifmu (${assigned.code}).`
          : `Tulis salah satu kodenya di caption ya (contoh: ${sampleCode}) biar langsung tepat masuknya.`,
      );
    } else {
      lines.push(
        "",
        "Saat ini belum ada trip/vila aktif yang terdaftar. Kalau perlu kode trip/vila, coba kabari admin keuangan dulu ya.",
      );
    }

    if (input?.includePrivacyNotice !== false) {
      lines.push(
        "",
        "ℹ️ Info singkat: bukti yang dikirim akan diproses dan disimpan perusahaan untuk pencatatan keuangan.",
      );
    }

    lines.push("Ketik /help kalau butuh daftar menu atau bantuan.");
    return lines.join("\n");
  },

  /**
   * Menu bantuan terkategorisasi (/help).
   * Sengaja berbeda dari /start (onboarding) dan /tips (cara foto/rekam) agar tidak repetitif,
   * serta tidak menampilkan /start di dalam daftar perintah.
   */
  helpMenu: (input?: { staffName?: string | null }) => {
    const firstName = extractFirstName(input?.staffName);
    const opener = firstName
      ? `Ada yang bisa dibantu, ${firstName}? Ini daftar menu yang bisa kamu pakai:`
      : "Ada yang bisa dibantu? Ini daftar menu yang bisa kamu pakai:";

    return [
      opener,
      "",
      "📝 Catat Pengeluaran",
      "• Kirim foto nota, PDF, atau voice note langsung ke chat ini",
      "• /voice — catat lewat teks atau lihat panduan voice note",
      "",
      "🔍 Cek Nota & Trip",
      "• /trip — lihat daftar kode trip/vila aktif",
      "• /status — cek status 5 nota terakhirmu",
      "• /summary — ringkasan pengeluaran & notamu",
      "",
      "📊 Keuangan & Laporan (Tim Keuangan)",
      "• /invoice — cek ringkasan status invoice",
      "• /report — ringkasan & info ekspor laporan",
      "• /close — cek status tutup buku bulanan",
      "",
      "💡 Panduan",
      "• /tips — tips biar nota langsung kebaca akurat",
      "",
      "Kalau ada kendala atau butuh bantuan tim langsung, tinggal hubungi admin keuangan ya.",
    ].join("\n");
  },

  /**
   * Tips praktis pengambilan bukti (/tips). Fokus pada kualitas bukti, bukan mengulang daftar menu.
   */
  photoTips: [
    "📸 Tips biar notamu langsung kebaca akurat sekali kirim:",
    "",
    "• Foto nota: pastikan seluruh kertas masuk frame (dari nama toko sampai total bawah), cukup terang, dan nggak blur/miring.",
    "• Nota digital: langsung kirim file PDF-nya aja biar makin tajam (maks. 10 MB).",
    "• Voice note / teks: sebutkan nama tempat, nominal, dan kode trip/vila. Contoh: /voice Bensin 150rb SPBU Kuta BALI-012.",
    "• Lupa tulis kode trip/vila? Tenang, nanti saya tanya balik—kamu tinggal balas kodenya aja.",
  ].join("\n"),

  voiceGuide: [
    "🎙️ Mau catat pengeluaran tanpa foto nota? Bisa banget:",
    "",
    "• Rekam voice note: sebutkan tempat belanja, rincian singkat, nominal, dan kode trip/vila.",
    "• Atau ketik langsung, contoh: /voice Bensin 150rb SPBU Kuta BALI-012",
    "",
    "Karena tanpa foto nota fisik, catatannya bakal otomatis masuk antrean pengecekan tim keuangan ya.",
  ].join("\n"),

  casualGreeting: (staffName?: string | null) => {
    const firstName = extractFirstName(staffName);
    const hi = firstName ? `Halo ${firstName}! 👋` : "Halo! 👋";
    return `${hi} Ada nota yang mau dicatat hari ini? Langsung kirim foto, PDF, atau voice note ke sini ya. Ketik /help kalau butuh daftar menu.`;
  },

  casualThanks: (staffName?: string | null) => {
    const firstName = extractFirstName(staffName);
    const namePart = firstName ? `, ${firstName}` : "";
    return `Sama-sama${namePart}! Kabari aja kapan pun ada nota baru yang mau dicatat ya 😊`;
  },

  unknownCommand: (command: string) =>
    `Hmm, perintah ${command} belum saya kenal nih. Coba ketik /help untuk lihat daftar menu yang tersedia ya.`,

  fallbackUnknown: (staffName?: string | null) => {
    const firstName = extractFirstName(staffName);
    const lead = firstName
      ? `Maaf ${firstName}, saya belum nangkep maksud pesan barusan nih.`
      : "Maaf, saya belum nangkep maksud pesan barusan nih.";
    return [
      lead,
      "Kalau mau catat pengeluaran, langsung kirim foto/PDF/voice note, atau ketik pakai format /voice (contoh: /voice Parkir 25rb BALI-012).",
      "Ketik /help untuk lihat semua menu, atau hubungi admin keuangan kalau butuh bantuan langsung ya.",
    ].join("\n");
  },

  activeCostCenters: (
    items: BotCostCenterItem[],
    assignedCostCenterId?: string | null,
  ) => {
    if (items.length === 0) {
      return "Belum ada trip atau vila yang aktif saat ini. Coba hubungi admin keuangan perusahaan ya.";
    }
    const lines = formatCostCenterBullets(items, assignedCostCenterId);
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
      return "Kamu belum pernah kirim nota nih. Kirim foto, PDF, atau voice note pertamamu kapan aja ya!";
    }
    const lines = items.map((item, idx) => {
      const datePart = item.docDate ? formatDateId(item.docDate) : "Tanggal -";
      const amountPart =
        item.totalAmount !== null ? formatRupiah(item.totalAmount) : "Nominal -";
      return `${idx + 1}. ${datePart} · ${amountPart} — ${STAFF_SAFE_STATUS_LABELS[item.status]}`;
    });
    return ["🧾 Status nota terakhirmu:", ...lines].join("\n");
  },

  staffSummary: (input: {
    firstName?: string;
    monthLabel: string;
    totalCount: number;
    recordedCount: number;
    recordedAmount: number;
    reviewCount: number;
    clarificationCount: number;
    orgReviewQueueCount?: number;
  }) => {
    const namePart = input.firstName ? ` ${input.firstName}` : "";
    if (input.totalCount === 0 && input.orgReviewQueueCount === undefined) {
      return `Belum ada nota yang kamu kirim di ${input.monthLabel}, nih${namePart ? `${namePart}` : ""}. Langsung kirim foto, PDF, atau voice note kapan aja ya!`;
    }

    const lines = [
      `📊 Ringkasan notamu (${input.monthLabel}):`,
      `• Total nota masuk: ${input.totalCount} nota`,
      `• Tercatat / disetujui: ${input.recordedCount} nota (${formatRupiah(input.recordedAmount)})`,
      `• Sedang dicek tim keuangan: ${input.reviewCount} nota`,
      `• Perlu dilengkapi: ${input.clarificationCount} nota`,
    ];

    if (typeof input.orgReviewQueueCount === "number") {
      lines.push(
        "",
        `🗂️ Info tim keuangan: ada ${input.orgReviewQueueCount} nota menunggu tinjauan di dashboard Closr.`,
      );
    }

    lines.push("", "Ketik /status untuk lihat rincian 5 nota terakhirmu.");
    return lines.join("\n");
  },

  invoiceSummaryForMember: (input: {
    draftCount: number;
    draftTotal: number;
    approvedCount: number;
    approvedTotal: number;
    sentCount: number;
    sentTotal: number;
  }) => {
    const totalCount =
      input.draftCount + input.approvedCount + input.sentCount;
    if (totalCount === 0) {
      return "Belum ada invoice yang tercatat di sistem. Catat invoice baru lewat menu Pendapatan di dashboard web Closr ya.";
    }
    return [
      "🧾 Ringkasan status invoice perusahaan:",
      `• Draf (menunggu persetujuan): ${input.draftCount} invoice · ${formatRupiah(input.draftTotal)}`,
      `• Disetujui (siap unduh PDF): ${input.approvedCount} invoice · ${formatRupiah(input.approvedTotal)}`,
      `• Terkirim ke klien: ${input.sentCount} invoice · ${formatRupiah(input.sentTotal)}`,
      "",
      "Untuk menyetujui invoice atau unduh PDF resmi, buka menu Pendapatan di dashboard web Closr ya.",
    ].join("\n");
  },

  reportSummaryForMember: (input: {
    monthLabel: string;
    recordedExpense: number;
    approvedRevenue: number;
    approvedTemplateCount: number;
  }) => {
    const draftProfit = input.approvedRevenue - input.recordedExpense;
    return [
      `📈 Ringkasan keuangan sementara (${input.monthLabel}):`,
      `• Pendapatan disetujui: ${formatRupiah(input.approvedRevenue)}`,
      `• Pengeluaran tercatat: ${formatRupiah(input.recordedExpense)}`,
      `• Selisih sementara (draf): ${formatRupiah(draftProfit)}`,
      `• Template perusahaan aktif: ${input.approvedTemplateCount} template`,
      "",
      "Laporan lengkap (Pengeluaran, Laba-Rugi Trip/Vila, Jurnal CSV, & Template Excel) bisa langsung diunduh lewat menu Laporan di dashboard web Closr ya.",
    ].join("\n");
  },

  closingStatusForMember: (input: {
    monthLabel: string;
    periodStatus: "open" | "closed";
    hangingReceiptCount: number;
    draftInvoiceCount: number;
    latestClosedMonthLabel?: string | null;
  }) => {
    const statusText =
      input.periodStatus === "closed"
        ? "🔒 Tertutup & Terkunci"
        : "🟢 Terbuka";
    const lines = [
      `📅 Status tutup buku ${input.monthLabel}: ${statusText}`,
      `• Nota menggantung: ${input.hangingReceiptCount} nota`,
      `• Invoice masih draf: ${input.draftInvoiceCount} invoice`,
    ];
    if (input.latestClosedMonthLabel) {
      lines.push(`• Periode tertutup terakhir: ${input.latestClosedMonthLabel}`);
    }
    lines.push(
      "",
      "Cek daftar periksa lengkap & tutup periode lewat menu Tutup Buku di dashboard web Closr ya.",
    );
    return lines.join("\n");
  },

  financeDashboardOnly: (input: {
    command: "/invoice" | "/report" | "/close";
    staffName?: string | null;
  }) => {
    const firstName = extractFirstName(input.staffName);
    const greet = firstName ? `Halo ${firstName}, ` : "";
    const topicMap: Record<"/invoice" | "/report" | "/close", string> = {
      "/invoice": "pengelolaan & unduh PDF invoice",
      "/report": "laporan keuangan & ekspor Excel",
      "/close": "daftar periksa & tutup periode bulanan",
    };
    return `${greet}${topicMap[input.command]} khusus diakses tim keuangan & pemilik usaha lewat dashboard web Closr ya.\n\nKalau mau cek nota operasionalmu sendiri, ketik /status atau /summary.`;
  },

  unregisteredSender:
    "Nomor atau akun ini belum terdaftar di sistem perusahaan nih. Coba hubungi admin keuangan biar akunmu segera didaftarkan ya.",
  notAReceipt:
    "Kayaknya ini bukan bukti nota deh. Coba kirim foto nota, PDF kuitansi, atau voice note pengeluaran ya.",
  retakePhoto:
    "Fotonya masih belum kebaca nih. Tolong foto ulang ya: pastikan seluruh nota kelihatan, nggak miring, dan cahayanya cukup terang.",
  missingDate:
    "Notanya udah masuk, tapi tanggalnya nggak kebaca. Balas chat ini pakai tanggal notanya ya, contoh: 23/12.",
  failedProcessing:
    "Notanya udah masuk, tapi belum berhasil kebaca. Tenang, tim keuangan nanti bantu proses ulang ya.",
  unsupportedFile:
    "Format atau ukuran filenya belum didukung nih. Kirim foto (JPG/PNG/WEBP), PDF, atau voice note (OGG) maksimal 10 MB ya.",
  unreadableAudioOrText:
    "Nominal pengeluarannya belum ketangkap nih. Coba kirim ulang voice note atau teks yang jelas menyebut tempat belanja dan nominalnya ya.",
  costCenterNotFound: (code: string, activeCostCenters?: BotCostCenterItem[]) =>
    `Kode trip/vila "${code}" nggak ketemu nih. ${formatQuickCodeHint(activeCostCenters)} Balas pakai salah satu kodenya ya.`,
  missingCostCenter: (
    amount: number | null,
    activeCostCenters?: BotCostCenterItem[],
  ) => {
    const base = `Nota ${amount !== null ? formatRupiah(amount) : "ini"} buat trip/vila yang mana ya?`;
    if (activeCostCenters && activeCostCenters.length > 0) {
      return `${base}\n${formatQuickCodeHint(activeCostCenters)} Balas pakai kodenya ya.`;
    }
    return `${base} Balas pakai kodenya ya (atau ketik /trip untuk lihat daftar aktif).`;
  },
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

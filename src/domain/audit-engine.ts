import type { ReceiptStatus } from "./receipt-status";

export type AuditSeverity = "info" | "yellow" | "red";
export type AuditFlag = "green" | "yellow" | "red";

export type ReceiptSource =
  | "whatsapp_image"
  | "whatsapp_audio"
  | "whatsapp_text"
  | "telegram_image"
  | "telegram_audio"
  | "telegram_text"
  | "manual";

export interface AuditThresholds {
  markup_warn_pct: number;
  markup_red_pct: number;
  markup_min_diff_idr: number;
  budget_info_pct: number;
  budget_warn_pct: number;
  budget_red_pct: number;
  min_confidence: number;
  high_value_threshold_idr: number;
  phash_max_distance: number;
  max_receipt_age_days: number;
}

export const DEFAULT_AUDIT_THRESHOLDS: AuditThresholds = {
  markup_warn_pct: 10,
  markup_red_pct: 20,
  markup_min_diff_idr: 10000,
  budget_info_pct: 80,
  budget_warn_pct: 90,
  budget_red_pct: 100,
  min_confidence: 0.75,
  high_value_threshold_idr: 1000000,
  phash_max_distance: 8,
  max_receipt_age_days: 30,
};

export interface AuditLineItemInput {
  rawName: string;
  normalizedName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  amount: number;
}

export interface AuditReceiptInput {
  id: string;
  source: ReceiptSource;
  vendorId: string | null;
  vendorNormalizedName: string | null;
  receiptNumber: string | null;
  docDate: string | null; // YYYY-MM-DD
  totalAmount: number | null;
  subtotal: number | null;
  discount: number | null;
  taxAndFee: number | null;
  category: string | null;
  costCenterId: string | null;
  fileSha256: string | null;
  imagePhash: string | null;
  confidence: number | null;
  isReadable: boolean;
  isHandwritten: boolean;
  hasVisibleEdits: boolean;
  items: AuditLineItemInput[];
}

export interface PriorReceiptCandidate {
  id: string;
  status: ReceiptStatus;
  vendorId: string | null;
  vendorNormalizedName: string | null;
  receiptNumber: string | null;
  docDate: string | null;
  totalAmount: number | null;
  fileSha256: string | null;
  imagePhash: string | null;
}

export interface ReferencePriceInput {
  normalizedName: string;
  unit: string;
  price: number;
  validFrom: string; // YYYY-MM-DD
}

export interface HistoricalItemPriceInput {
  normalizedName: string;
  unit: string;
  unitPrice: number;
  docDate: string; // YYYY-MM-DD
}

export interface BudgetSnapshotInput {
  budgetAmount: number;
  spentAmount: number;
  pendingAmount: number;
}

export interface CostCenterAuditInput {
  id: string;
  type: "trip" | "villa";
  code: string;
  startDate: string | null;
  endDate: string | null;
}

export interface AuditEvaluationInput {
  now: Date;
  thresholds: AuditThresholds;
  receipt: AuditReceiptInput;
  costCenter: CostCenterAuditInput | null;
  priorReceipts: PriorReceiptCandidate[];
  referencePrices: ReferencePriceInput[];
  historicalItemPrices: HistoricalItemPriceInput[];
  budget: BudgetSnapshotInput | null;
}

export interface AuditFindingDraft {
  ruleId: string;
  severity: AuditSeverity;
  message: string;
  evidence: Record<string, unknown>;
  canStaffClarify: boolean;
}

export interface AuditEvaluationResult {
  flag: AuditFlag;
  suggestedStatus: "auto_recorded" | "needs_clarification" | "needs_review";
  findings: AuditFindingDraft[];
  duplicateOf: string | null;
}

const HEX_64BIT_PATTERN = /^[0-9a-fA-F]{16}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const NON_EVIDENCE_SOURCES: ReadonlySet<ReceiptSource> = new Set([
  "whatsapp_audio",
  "whatsapp_text",
  "telegram_audio",
  "telegram_text",
]);

/**
 * Hitung jarak Hamming 64-bit secara murni (tanpa dependensi library gambar).
 */
export function hammingDistanceHex64(a: string, b: string): number {
  if (!HEX_64BIT_PATTERN.test(a) || !HEX_64BIT_PATTERN.test(b)) {
    throw new Error("Hash perceptual harus berupa 16 karakter heksadesimal.");
  }
  let xor = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let distance = 0;
  while (xor > 0n) {
    distance += Number(xor & 1n);
    xor >>= 1n;
  }
  return distance;
}

function safeHammingDistance(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  if (!HEX_64BIT_PATTERN.test(a) || !HEX_64BIT_PATTERN.test(b)) return null;
  return hammingDistanceHex64(a, b);
}

function normalizeReceiptNumber(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function isSameVendor(a: AuditReceiptInput, b: PriorReceiptCandidate): boolean {
  if (a.vendorId && b.vendorId && a.vendorId === b.vendorId) {
    return true;
  }
  if (
    a.vendorNormalizedName &&
    b.vendorNormalizedName &&
    a.vendorNormalizedName.trim().toLowerCase() ===
      b.vendorNormalizedName.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

function parseIsoDateUtcMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

function toJakartaIsoDate(date: Date): string {
  // Asia/Jakarta adalah UTC+7 tanpa daylight saving time.
  const jakartaMs = date.getTime() + 7 * 60 * 60 * 1000;
  const shifted = new Date(jakartaMs);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function diffDays(earlierIso: string, laterIso: string): number | null {
  const a = parseIsoDateUtcMs(earlierIso);
  const b = parseIsoDateUtcMs(laterIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / DAY_MS);
}

function computeMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

function resolveReferencePrice(
  item: AuditLineItemInput,
  docDate: string | null,
  nowDateIso: string,
  referencePrices: ReferencePriceInput[],
  historicalItemPrices: HistoricalItemPriceInput[],
): { price: number; source: "owner_reference" | "historical_median" } | null {
  const targetName = item.normalizedName.trim().toLowerCase();
  const targetUnit = item.unit.trim().toLowerCase();
  const refDate = docDate ?? nowDateIso;

  // 1. Harga acuan resmi dari Owner
  const ownerCandidates = referencePrices
    .filter(
      (rp) =>
        rp.normalizedName.trim().toLowerCase() === targetName &&
        rp.unit.trim().toLowerCase() === targetUnit &&
        rp.validFrom <= refDate,
    )
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : a.validFrom > b.validFrom ? -1 : 0));

  if (ownerCandidates[0] && ownerCandidates[0].price > 0) {
    return { price: ownerCandidates[0].price, source: "owner_reference" };
  }

  // 2. Median 5 harga satuan terakhir dalam 90 hari (minimal 3 data)
  const recentHistory = historicalItemPrices
    .filter((hp) => {
      if (
        hp.normalizedName.trim().toLowerCase() !== targetName ||
        hp.unit.trim().toLowerCase() !== targetUnit ||
        hp.unitPrice <= 0
      ) {
        return false;
      }
      const age = diffDays(hp.docDate, refDate);
      return age !== null && age >= 0 && age <= 90;
    })
    .sort((a, b) => (a.docDate < b.docDate ? 1 : a.docDate > b.docDate ? -1 : 0))
    .slice(0, 5);

  if (recentHistory.length >= 3) {
    const median = computeMedian(recentHistory.map((h) => h.unitPrice));
    if (median > 0) {
      return { price: median, source: "historical_median" };
    }
  }

  return null;
}

/**
 * Mesin audit deterministik Closr (docs/AUDIT_RULES.md).
 * Fungsi murni tanpa efek samping dan tanpa pemanggilan AI.
 */
export function evaluateReceiptAudit(
  input: AuditEvaluationInput,
): AuditEvaluationResult {
  const { now, thresholds, receipt, costCenter, priorReceipts, referencePrices, historicalItemPrices, budget } =
    input;
  const findings: AuditFindingDraft[] = [];
  let redDuplicateOf: string | null = null;
  let yellowDuplicateOf: string | null = null;

  const currentNum = normalizeReceiptNumber(receipt.receiptNumber);

  // ============================================================================
  // 1. NOTA GANDA (D-01 .. D-07)
  // ============================================================================
  const addedDuplicateRules = new Set<string>();

  for (const prior of priorReceipts) {
    if (prior.id === receipt.id) continue;

    // D-01: SHA-256 identik (berlaku juga terhadap nota rejected)
    if (
      !addedDuplicateRules.has("D-01") &&
      receipt.fileSha256 &&
      prior.fileSha256 &&
      receipt.fileSha256 === prior.fileSha256
    ) {
      addedDuplicateRules.add("D-01");
      if (!redDuplicateOf) redDuplicateOf = prior.id;
      findings.push({
        ruleId: "D-01",
        severity: "red",
        message: "File foto nota identik dengan nota yang pernah dikirim sebelumnya.",
        evidence: {
          prior_receipt_id: prior.id,
          prior_status: prior.status,
          match_type: "sha256",
        },
        canStaffClarify: false,
      });
      continue;
    }

    // Aturan D-02..D-07 tidak menyertakan nota rejected
    if (prior.status === "rejected") continue;

    const sameVendor = isSameVendor(receipt, prior);
    const priorNum = normalizeReceiptNumber(prior.receiptNumber);
    const sameDate = Boolean(receipt.docDate && prior.docDate && receipt.docDate === prior.docDate);
    const sameTotal =
      receipt.totalAmount !== null &&
      prior.totalAmount !== null &&
      receipt.totalAmount === prior.totalAmount;

    // D-02: Vendor sama dan nomor nota sama
    if (
      !addedDuplicateRules.has("D-02") &&
      sameVendor &&
      currentNum !== null &&
      priorNum !== null &&
      currentNum === priorNum
    ) {
      addedDuplicateRules.add("D-02");
      if (!redDuplicateOf) redDuplicateOf = prior.id;
      findings.push({
        ruleId: "D-02",
        severity: "red",
        message: `Vendor dan nomor nota (${receipt.receiptNumber}) sama dengan nota sebelumnya.`,
        evidence: {
          prior_receipt_id: prior.id,
          receipt_number: receipt.receiptNumber,
        },
        canStaffClarify: false,
      });
    }

    // D-03: Vendor, tanggal, total sama, serta salah satu/kedua nomor nota kosong
    if (
      !addedDuplicateRules.has("D-03") &&
      sameVendor &&
      sameDate &&
      sameTotal &&
      (currentNum === null || priorNum === null)
    ) {
      addedDuplicateRules.add("D-03");
      if (!redDuplicateOf) redDuplicateOf = prior.id;
      findings.push({
        ruleId: "D-03",
        severity: "red",
        message: "Vendor, tanggal, dan total sama dengan nota sebelumnya (nomor nota kosong).",
        evidence: {
          prior_receipt_id: prior.id,
          doc_date: receipt.docDate,
          total_amount: receipt.totalAmount,
        },
        canStaffClarify: false,
      });
    }

    // D-04 & D-05: Perceptual hash <= threshold
    const phashDist = safeHammingDistance(receipt.imagePhash, prior.imagePhash);
    if (phashDist !== null && phashDist <= thresholds.phash_max_distance) {
      if (sameTotal && !addedDuplicateRules.has("D-04")) {
        addedDuplicateRules.add("D-04");
        if (!redDuplicateOf) redDuplicateOf = prior.id;
        findings.push({
          ruleId: "D-04",
          severity: "red",
          message: "Foto nota sangat mirip dengan nota sebelumnya dan totalnya sama.",
          evidence: {
            prior_receipt_id: prior.id,
            phash_distance: phashDist,
            total_amount: receipt.totalAmount,
          },
          canStaffClarify: false,
        });
      } else if (
        !sameTotal &&
        receipt.totalAmount !== null &&
        prior.totalAmount !== null &&
        !addedDuplicateRules.has("D-05")
      ) {
        addedDuplicateRules.add("D-05");
        if (!yellowDuplicateOf) yellowDuplicateOf = prior.id;
        findings.push({
          ruleId: "D-05",
          severity: "yellow",
          message: "Foto nota sangat mirip dengan nota sebelumnya tetapi totalnya berbeda.",
          evidence: {
            prior_receipt_id: prior.id,
            phash_distance: phashDist,
            prior_total_amount: prior.totalAmount,
            total_amount: receipt.totalAmount,
          },
          canStaffClarify: false,
        });
      }
    }

    // D-06: Total sama, vendor sama, selisih tanggal 1 hari
    if (
      !addedDuplicateRules.has("D-06") &&
      sameVendor &&
      sameTotal &&
      receipt.docDate &&
      prior.docDate
    ) {
      const gap = diffDays(prior.docDate, receipt.docDate);
      if (gap !== null && Math.abs(gap) === 1) {
        addedDuplicateRules.add("D-06");
        if (!yellowDuplicateOf) yellowDuplicateOf = prior.id;
        findings.push({
          ruleId: "D-06",
          severity: "yellow",
          message: "Vendor dan total sama dengan nota berjarak 1 hari sebelumnya.",
          evidence: {
            prior_receipt_id: prior.id,
            prior_doc_date: prior.docDate,
            doc_date: receipt.docDate,
          },
          canStaffClarify: false,
        });
      }
    }

    // D-07: Vendor, tanggal, total sama, tetapi nomor nota berbeda
    if (
      !addedDuplicateRules.has("D-07") &&
      sameVendor &&
      sameDate &&
      sameTotal &&
      currentNum !== null &&
      priorNum !== null &&
      currentNum !== priorNum
    ) {
      addedDuplicateRules.add("D-07");
      if (!yellowDuplicateOf) yellowDuplicateOf = prior.id;
      findings.push({
        ruleId: "D-07",
        severity: "yellow",
        message: "Vendor, tanggal, dan total sama dengan nota lain namun nomor nota berbeda.",
        evidence: {
          prior_receipt_id: prior.id,
          prior_receipt_number: prior.receiptNumber,
          receipt_number: receipt.receiptNumber,
        },
        canStaffClarify: false,
      });
    }
  }

  // ============================================================================
  // 2. MARKUP (M-01, M-02)
  // ============================================================================
  const todayJakarta = toJakartaIsoDate(now);

  for (const item of receipt.items) {
    if (item.unitPrice <= 0 || item.qty <= 0) continue;
    const ref = resolveReferencePrice(
      item,
      receipt.docDate,
      todayJakarta,
      referencePrices,
      historicalItemPrices,
    );
    if (!ref || item.unitPrice <= ref.price) continue;

    const diffPct = ((item.unitPrice - ref.price) / ref.price) * 100;
    const lineDiffIdr = Math.round((item.unitPrice - ref.price) * item.qty);

    if (lineDiffIdr < thresholds.markup_min_diff_idr) continue;

    if (diffPct > thresholds.markup_red_pct) {
      findings.push({
        ruleId: "M-01",
        severity: "red",
        message: `Harga ${item.rawName} lebih tinggi ${Math.round(diffPct)}% dari harga acuan (selisih Rp${lineDiffIdr.toLocaleString("id-ID")}).`,
        evidence: {
          item_name: item.rawName,
          normalized_name: item.normalizedName,
          unit: item.unit,
          qty: item.qty,
          unit_price: item.unitPrice,
          reference_price: ref.price,
          reference_source: ref.source,
          diff_pct: Number(diffPct.toFixed(2)),
          line_diff_idr: lineDiffIdr,
        },
        canStaffClarify: false,
      });
    } else if (diffPct > thresholds.markup_warn_pct) {
      findings.push({
        ruleId: "M-02",
        severity: "yellow",
        message: `Harga ${item.rawName} lebih tinggi ${Math.round(diffPct)}% dari harga acuan (selisih Rp${lineDiffIdr.toLocaleString("id-ID")}).`,
        evidence: {
          item_name: item.rawName,
          normalized_name: item.normalizedName,
          unit: item.unit,
          qty: item.qty,
          unit_price: item.unitPrice,
          reference_price: ref.price,
          reference_source: ref.source,
          diff_pct: Number(diffPct.toFixed(2)),
          line_diff_idr: lineDiffIdr,
        },
        canStaffClarify: false,
      });
    }
  }

  // ============================================================================
  // 3. OVER-BUDGET (B-01 .. B-04)
  // ============================================================================
  if (receipt.costCenterId !== null) {
    if (!budget) {
      findings.push({
        ruleId: "B-04",
        severity: "yellow",
        message: `Anggaran untuk ${costCenter?.code ?? "trip/vila ini"} kategori ${receipt.category ?? "umum"} belum diisi.`,
        evidence: {
          cost_center_id: receipt.costCenterId,
          category: receipt.category,
        },
        canStaffClarify: false,
      });
    } else if (receipt.totalAmount !== null) {
      const projected = budget.spentAmount + receipt.totalAmount;
      const pct =
        budget.budgetAmount === 0
          ? projected > 0
            ? Infinity
            : 0
          : (projected / budget.budgetAmount) * 100;

      if (pct > thresholds.budget_red_pct) {
        findings.push({
          ruleId: "B-01",
          severity: "red",
          message: `Proyeksi belanja mencapai ${Number.isFinite(pct) ? Math.round(pct) : ">100"}% dari anggaran (melebihi plafon).`,
          evidence: {
            budget_amount: budget.budgetAmount,
            spent_amount: budget.spentAmount,
            pending_amount: budget.pendingAmount,
            receipt_amount: receipt.totalAmount,
            projected_amount: projected,
            projected_pct: Number.isFinite(pct) ? Number(pct.toFixed(2)) : null,
          },
          canStaffClarify: false,
        });
      } else if (pct > thresholds.budget_warn_pct) {
        findings.push({
          ruleId: "B-02",
          severity: "yellow",
          message: `Proyeksi belanja mencapai ${Math.round(pct)}% dari anggaran.`,
          evidence: {
            budget_amount: budget.budgetAmount,
            spent_amount: budget.spentAmount,
            pending_amount: budget.pendingAmount,
            receipt_amount: receipt.totalAmount,
            projected_amount: projected,
            projected_pct: Number(pct.toFixed(2)),
          },
          canStaffClarify: false,
        });
      } else if (pct > thresholds.budget_info_pct) {
        findings.push({
          ruleId: "B-03",
          severity: "info",
          message: `Proyeksi belanja mencapai ${Math.round(pct)}% dari anggaran.`,
          evidence: {
            budget_amount: budget.budgetAmount,
            spent_amount: budget.spentAmount,
            pending_amount: budget.pendingAmount,
            receipt_amount: receipt.totalAmount,
            projected_amount: projected,
            projected_pct: Number(pct.toFixed(2)),
          },
          canStaffClarify: false,
        });
      }
    }
  }

  // ============================================================================
  // 4. KUALITAS & KEWAJARAN (Q-01 .. Q-09)
  // ============================================================================
  const missingFields: string[] = [];
  if (!receipt.vendorNormalizedName || !receipt.vendorNormalizedName.trim()) {
    missingFields.push("vendor");
  }
  if (!receipt.docDate) {
    missingFields.push("doc_date");
  }
  if (receipt.totalAmount === null) {
    missingFields.push("total_amount");
  }
  if (missingFields.length > 0) {
    findings.push({
      ruleId: "Q-01",
      severity: "yellow",
      message: `Data penting belum lengkap: ${missingFields.join(", ")}.`,
      evidence: { missing_fields: missingFields },
      canStaffClarify: true,
    });
  }

  if (
    !receipt.isReadable ||
    (receipt.confidence !== null && receipt.confidence < thresholds.min_confidence)
  ) {
    findings.push({
      ruleId: "Q-02",
      severity: "yellow",
      message: "Tingkat keyakinan pembacaan nota rendah atau foto kurang jelas.",
      evidence: {
        is_readable: receipt.isReadable,
        confidence: receipt.confidence,
        min_confidence: thresholds.min_confidence,
      },
      canStaffClarify: true,
    });
  }

  if (receipt.items.length > 0 && receipt.totalAmount !== null) {
    let lineMismatch = false;
    let sumItems = 0;
    for (const item of receipt.items) {
      sumItems += item.amount;
      const expectedLine = Math.round(item.qty * item.unitPrice);
      if (Math.abs(expectedLine - item.amount) > 1) {
        lineMismatch = true;
      }
    }
    const expectedTotal =
      sumItems + (receipt.taxAndFee ?? 0) - (receipt.discount ?? 0);
    const totalMismatch = Math.abs(expectedTotal - receipt.totalAmount) > 1;
    const subtotalMismatch =
      receipt.subtotal !== null && Math.abs(sumItems - receipt.subtotal) > 1;

    if (lineMismatch || totalMismatch || subtotalMismatch) {
      findings.push({
        ruleId: "Q-03",
        severity: "yellow",
        message: "Hitungan baris item atau total nominal pada nota tidak cocok.",
        evidence: {
          sum_items: sumItems,
          expected_total: expectedTotal,
          total_amount: receipt.totalAmount,
          line_mismatch: lineMismatch,
        },
        canStaffClarify: false,
      });
    }
  }

  if (receipt.docDate) {
    const ageDays = diffDays(receipt.docDate, todayJakarta);
    const isFuture = ageDays !== null && ageDays < 0;
    const isTooOld = ageDays !== null && ageDays > thresholds.max_receipt_age_days;

    let outsideTrip = false;
    if (costCenter?.type === "trip") {
      if (costCenter.startDate) {
        const beforeStart = diffDays(receipt.docDate, costCenter.startDate);
        if (beforeStart !== null && beforeStart > 1) {
          outsideTrip = true;
        }
      }
      if (costCenter.endDate) {
        const afterEnd = diffDays(costCenter.endDate, receipt.docDate);
        if (afterEnd !== null && afterEnd > 1) {
          outsideTrip = true;
        }
      }
    }

    if (isFuture || isTooOld || outsideTrip) {
      findings.push({
        ruleId: "Q-04",
        severity: "yellow",
        message: isFuture
          ? "Tanggal nota berada di masa depan."
          : isTooOld
            ? `Tanggal nota lebih dari ${thresholds.max_receipt_age_days} hari yang lalu.`
            : "Tanggal nota berada di luar periode trip (toleransi 1 hari).",
        evidence: {
          doc_date: receipt.docDate,
          today: todayJakarta,
          age_days: ageDays,
          trip_start: costCenter?.startDate ?? null,
          trip_end: costCenter?.endDate ?? null,
        },
        canStaffClarify: false,
      });
    }
  }

  if (receipt.hasVisibleEdits) {
    findings.push({
      ruleId: "Q-05",
      severity: "red",
      message: "Terdapat coretan atau angka yang tampak diubah pada nota.",
      evidence: { has_visible_edits: true },
      canStaffClarify: false,
    });
  }

  if (receipt.isHandwritten) {
    findings.push({
      ruleId: "Q-06",
      severity: "yellow",
      message: "Nota berupa tulisan tangan, perlu verifikasi tim keuangan.",
      evidence: { is_handwritten: true },
      canStaffClarify: false,
    });
  }

  if (
    receipt.totalAmount !== null &&
    receipt.totalAmount > thresholds.high_value_threshold_idr
  ) {
    findings.push({
      ruleId: "Q-07",
      severity: "yellow",
      message: `Nominal nota melebihi batas Rp${thresholds.high_value_threshold_idr.toLocaleString("id-ID")}.`,
      evidence: {
        total_amount: receipt.totalAmount,
        threshold: thresholds.high_value_threshold_idr,
      },
      canStaffClarify: false,
    });
  }

  if (NON_EVIDENCE_SOURCES.has(receipt.source)) {
    findings.push({
      ruleId: "Q-08",
      severity: "yellow",
      message: "Nota berasal dari pesan suara atau teks tanpa foto bukti.",
      evidence: { source: receipt.source },
      canStaffClarify: false,
    });
  }

  if (receipt.costCenterId === null) {
    findings.push({
      ruleId: "Q-09",
      severity: "yellow",
      message: "Kode trip atau vila belum diketahui.",
      evidence: {},
      canStaffClarify: true,
    });
  }

  // ============================================================================
  // 5. PENENTUAN BENDERA & STATUS AKHIR
  // ============================================================================
  const actionableFindings = findings.filter((f) => f.severity !== "info");

  let flag: AuditFlag = "green";
  if (actionableFindings.some((f) => f.severity === "red")) {
    flag = "red";
  } else if (actionableFindings.some((f) => f.severity === "yellow")) {
    flag = "yellow";
  }

  let suggestedStatus: "auto_recorded" | "needs_clarification" | "needs_review" =
    "auto_recorded";

  if (actionableFindings.length > 0) {
    const allClarifiable = actionableFindings.every((f) => f.canStaffClarify);
    suggestedStatus = allClarifiable ? "needs_clarification" : "needs_review";
  }

  return {
    flag,
    suggestedStatus,
    findings,
    duplicateOf: redDuplicateOf ?? yellowDuplicateOf,
  };
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizeVendorName } from "@/ai/normalize";
import type { Extraction } from "@/ai/schemas";
import { ensurePeriodOpenForDates } from "@/db/m6-service";
import {
  canMemberDecideReceipt,
  type DecisionActorRole,
  type HumanDecisionAction,
} from "@/domain/approval";
import {
  DEFAULT_AUDIT_THRESHOLDS,
  evaluateReceiptAudit,
  type AuditEvaluationResult,
  type AuditLineItemInput,
  type AuditThresholds,
  type BudgetSnapshotInput,
  type CostCenterAuditInput,
  type HistoricalItemPriceInput,
  type PriorReceiptCandidate,
  type ReceiptSource,
  type ReferencePriceInput,
} from "@/domain/audit-engine";
import { extractMonthKey, normalizeCategoryKey } from "@/domain/budget";
import {
  transitionReceiptStatus,
  type ReceiptStatus,
} from "@/domain/receipt-status";

function parseThresholds(raw: unknown): AuditThresholds {
  if (!raw || typeof raw !== "object") return DEFAULT_AUDIT_THRESHOLDS;
  const obj = raw as Record<string, unknown>;
  const num = (key: keyof AuditThresholds): number => {
    const val = obj[key];
    return typeof val === "number" && Number.isFinite(val)
      ? val
      : DEFAULT_AUDIT_THRESHOLDS[key];
  };
  return {
    markup_warn_pct: num("markup_warn_pct"),
    markup_red_pct: num("markup_red_pct"),
    markup_min_diff_idr: num("markup_min_diff_idr"),
    budget_info_pct: num("budget_info_pct"),
    budget_warn_pct: num("budget_warn_pct"),
    budget_red_pct: num("budget_red_pct"),
    min_confidence: num("min_confidence"),
    high_value_threshold_idr: num("high_value_threshold_idr"),
    phash_max_distance: num("phash_max_distance"),
    max_receipt_age_days: num("max_receipt_age_days"),
  };
}

interface ReceiptRowForAudit {
  id: string;
  org_id: string;
  source: ReceiptSource;
  vendor_id: string | null;
  cost_center_id: string | null;
  receipt_number: string | null;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  file_sha256: string | null;
  image_phash: string | null;
  extraction: Extraction | null;
  confidence: number | null;
  status: ReceiptStatus;
}

/**
 * Mengambil seluruh konteks organisasi untuk satu nota, menjalankan mesin audit
 * deterministik, dan menyimpan hasilnya ke `audit_findings` (serta `duplicate_of`).
 */
export async function runAuditForReceipt(
  supabase: SupabaseClient,
  orgId: string,
  receiptId: string,
  options?: { now?: Date; persistFindings?: boolean },
): Promise<AuditEvaluationResult> {
  const now = options?.now ?? new Date();
  const persistFindings = options?.persistFindings ?? true;

  const { data: receiptData, error: receiptError } = await supabase
    .from("receipts")
    .select(
      "id, org_id, source, vendor_id, cost_center_id, receipt_number, doc_date, total_amount, category, file_sha256, image_phash, extraction, confidence, status",
    )
    .eq("org_id", orgId)
    .eq("id", receiptId)
    .single();

  if (receiptError || !receiptData) {
    throw new Error(
      `Nota tidak ditemukan untuk diaudit: ${receiptError?.message ?? receiptId}`,
    );
  }

  const receipt = receiptData as ReceiptRowForAudit;

  const [
    orgRes,
    vendorsRes,
    itemsRes,
    priorReceiptsRes,
    refPricesRes,
    costCenterRes,
    budgetsRes,
  ] = await Promise.all([
    supabase
      .from("organizations")
      .select("settings")
      .eq("id", orgId)
      .maybeSingle(),
    supabase
      .from("vendors")
      .select("id, normalized_name")
      .eq("org_id", orgId),
    supabase
      .from("receipt_items")
      .select("raw_name, normalized_name, qty, unit, unit_price, amount")
      .eq("org_id", orgId)
      .eq("receipt_id", receiptId),
    supabase
      .from("receipts")
      .select(
        "id, status, vendor_id, receipt_number, doc_date, total_amount, category, cost_center_id, file_sha256, image_phash",
      )
      .eq("org_id", orgId),
    supabase
      .from("reference_prices")
      .select("normalized_name, unit, price, valid_from")
      .eq("org_id", orgId),
    receipt.cost_center_id
      ? supabase
          .from("cost_centers")
          .select("id, type, code, start_date, end_date")
          .eq("org_id", orgId)
          .eq("id", receipt.cost_center_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    receipt.cost_center_id
      ? supabase
          .from("budgets")
          .select("id, cost_center_id, category, month, amount")
          .eq("org_id", orgId)
          .eq("cost_center_id", receipt.cost_center_id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const thresholds = parseThresholds(orgRes.data?.settings);

  const vendorMap = new Map<string, string>();
  for (const v of (vendorsRes.data ?? []) as Array<{
    id: string;
    normalized_name: string;
  }>) {
    vendorMap.set(v.id, v.normalized_name);
  }

  const allOrgReceipts = (priorReceiptsRes.data ?? []) as Array<{
    id: string;
    status: ReceiptStatus;
    vendor_id: string | null;
    receipt_number: string | null;
    doc_date: string | null;
    total_amount: number | null;
    category: string | null;
    cost_center_id: string | null;
    file_sha256: string | null;
    image_phash: string | null;
  }>;

  const priorReceipts: PriorReceiptCandidate[] = allOrgReceipts
    .filter((r) => r.id !== receiptId)
    .map((r) => ({
      id: r.id,
      status: r.status,
      vendorId: r.vendor_id,
      vendorNormalizedName: r.vendor_id ? (vendorMap.get(r.vendor_id) ?? null) : null,
      receiptNumber: r.receipt_number,
      docDate: r.doc_date,
      totalAmount: r.total_amount !== null ? Number(r.total_amount) : null,
      fileSha256: r.file_sha256,
      imagePhash: r.image_phash,
    }));

  const items: AuditLineItemInput[] = (
    (itemsRes.data ?? []) as Array<{
      raw_name: string;
      normalized_name: string;
      qty: number;
      unit: string;
      unit_price: number;
      amount: number;
    }>
  ).map((i) => ({
    rawName: i.raw_name,
    normalizedName: i.normalized_name,
    qty: Number(i.qty),
    unit: i.unit,
    unitPrice: Number(i.unit_price),
    amount: Number(i.amount),
  }));

  const referencePrices: ReferencePriceInput[] = (
    (refPricesRes.data ?? []) as Array<{
      normalized_name: string;
      unit: string;
      price: number;
      valid_from: string;
    }>
  ).map((rp) => ({
    normalizedName: rp.normalized_name,
    unit: rp.unit,
    price: Number(rp.price),
    validFrom: rp.valid_from,
  }));

  // Ambil harga historis item dari nota approved / auto_recorded jika ada item pada nota ini
  let historicalItemPrices: HistoricalItemPriceInput[] = [];
  if (items.length > 0) {
    const approvedReceiptDateMap = new Map<string, string>();
    for (const r of allOrgReceipts) {
      if (
        r.id !== receiptId &&
        (r.status === "approved" || r.status === "auto_recorded") &&
        r.doc_date
      ) {
        approvedReceiptDateMap.set(r.id, r.doc_date);
      }
    }

    const approvedIds = Array.from(approvedReceiptDateMap.keys());
    if (approvedIds.length > 0) {
      const { data: histItems } = await supabase
        .from("receipt_items")
        .select("receipt_id, normalized_name, unit, unit_price")
        .eq("org_id", orgId)
        .in("receipt_id", approvedIds);

      historicalItemPrices = (
        (histItems ?? []) as Array<{
          receipt_id: string;
          normalized_name: string;
          unit: string;
          unit_price: number;
        }>
      )
        .map((hi) => {
          const d = approvedReceiptDateMap.get(hi.receipt_id);
          if (!d) return null;
          return {
            normalizedName: hi.normalized_name,
            unit: hi.unit,
            unitPrice: Number(hi.unit_price),
            docDate: d,
          };
        })
        .filter((x): x is HistoricalItemPriceInput => x !== null);
    }
  }

  const costCenterRow = costCenterRes.data as {
    id: string;
    type: "trip" | "villa";
    code: string;
    start_date: string | null;
    end_date: string | null;
  } | null;

  const costCenter: CostCenterAuditInput | null = costCenterRow
    ? {
        id: costCenterRow.id,
        type: costCenterRow.type,
        code: costCenterRow.code,
        startDate: costCenterRow.start_date,
        endDate: costCenterRow.end_date,
      }
    : null;

  // Hitung snapshot anggaran untuk cost center + kategori (+ bulan untuk vila)
  let budgetSnapshot: BudgetSnapshotInput | null = null;
  if (receipt.cost_center_id) {
    const targetCategory = normalizeCategoryKey(receipt.category);
    const receiptMonth = extractMonthKey(receipt.doc_date);
    const ccBudgets = (budgetsRes.data ?? []) as Array<{
      id: string;
      cost_center_id: string;
      category: string;
      month: string | null;
      amount: number;
    }>;

    const matchedBudget =
      ccBudgets.find(
        (b) =>
          normalizeCategoryKey(b.category) === targetCategory &&
          (costCenterRow?.type === "villa"
            ? b.month === receiptMonth || b.month === null
            : b.month === null),
      ) ?? null;

    if (matchedBudget) {
      let spentAmount = 0;
      let pendingAmount = 0;
      for (const r of allOrgReceipts) {
        if (r.id === receiptId) continue;
        if (r.cost_center_id !== receipt.cost_center_id) continue;
        if (r.total_amount === null) continue;
        if (normalizeCategoryKey(r.category) !== targetCategory) continue;
        if (matchedBudget.month && extractMonthKey(r.doc_date) !== matchedBudget.month) {
          continue;
        }
        if (r.status === "approved" || r.status === "auto_recorded") {
          spentAmount += Number(r.total_amount);
        } else if (
          r.status === "needs_review" ||
          r.status === "needs_clarification"
        ) {
          pendingAmount += Number(r.total_amount);
        }
      }
      budgetSnapshot = {
        budgetAmount: Number(matchedBudget.amount),
        spentAmount,
        pendingAmount,
      };
    }
  }

  const ext = receipt.extraction;
  const vendorNorm = receipt.vendor_id
    ? (vendorMap.get(receipt.vendor_id) ?? null)
    : ext?.vendor_name
      ? normalizeVendorName(ext.vendor_name)
      : null;

  const result = evaluateReceiptAudit({
    now,
    thresholds,
    receipt: {
      id: receipt.id,
      source: receipt.source,
      vendorId: receipt.vendor_id,
      vendorNormalizedName: vendorNorm,
      receiptNumber: receipt.receipt_number,
      docDate: receipt.doc_date,
      totalAmount:
        receipt.total_amount !== null ? Number(receipt.total_amount) : null,
      subtotal: ext?.subtotal ?? null,
      discount: ext?.discount ?? null,
      taxAndFee: ext?.tax_and_fee ?? null,
      category: receipt.category,
      costCenterId: receipt.cost_center_id,
      fileSha256: receipt.file_sha256,
      imagePhash: receipt.image_phash,
      confidence:
        receipt.confidence !== null ? Number(receipt.confidence) : null,
      isReadable: ext?.quality?.is_readable ?? true,
      isHandwritten: ext?.quality?.is_handwritten ?? false,
      hasVisibleEdits: ext?.quality?.has_visible_edits ?? false,
      items,
    },
    costCenter,
    priorReceipts,
    referencePrices,
    historicalItemPrices,
    budget: budgetSnapshot,
  });

  if (persistFindings) {
    await supabase
      .from("audit_findings")
      .delete()
      .eq("org_id", orgId)
      .eq("receipt_id", receiptId);

    if (result.findings.length > 0) {
      await supabase.from("audit_findings").insert(
        result.findings.map((f) => ({
          org_id: orgId,
          receipt_id: receiptId,
          rule_id: f.ruleId,
          severity: f.severity,
          message: f.message,
          evidence: f.evidence,
          can_staff_clarify: f.canStaffClarify,
        })),
      );
    }
  }

  return result;
}

export const DecideReceiptInputSchema = z.object({
  orgId: z.string().min(1),
  receiptId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  actorPhone: z.string().nullable(),
  action: z.enum(["approve", "reject", "request_revision", "reopen"]),
  reason: z.string().trim().min(1, "Alasan keputusan wajib diisi."),
  expectedStatus: z.string().optional(),
});

export type DecideReceiptInput = z.infer<typeof DecideReceiptInputSchema>;

export type DecideReceiptResult =
  | {
      ok: true;
      nextStatus: ReceiptStatus;
      receiptTotalAmount: number | null;
      staffId: string | null;
    }
  | {
      ok: false;
      code: "VALIDATION" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "DB_ERROR";
      error: string;
      latestStatus?: ReceiptStatus;
    };

/**
 * Menjalankan keputusan manusia (Setujui / Tolak / Minta revisi / Buka ulang)
 * dengan hitung ulang over-budget (B-01), cek peran, cek self-approval,
 * cek konflik status, dan penulisan jejak audit.
 */
export async function decideReceipt(
  supabase: SupabaseClient,
  rawInput: DecideReceiptInput,
): Promise<DecideReceiptResult> {
  const parsed = DecideReceiptInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: parsed.error.issues[0]?.message ?? "Masukan keputusan tidak valid.",
    };
  }

  const input = parsed.data;

  const { data: receipt, error: receiptError } = await supabase
    .from("receipts")
    .select(
      "id, org_id, staff_id, status, flag, total_amount, doc_date, updated_at",
    )
    .eq("org_id", input.orgId)
    .eq("id", input.receiptId)
    .maybeSingle();

  if (receiptError || !receipt) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Nota tidak ditemukan.",
    };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, input.orgId, [
    receipt.doc_date as string | null,
  ]);
  if (!periodCheck.allowed) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: periodCheck.error,
    };
  }

  const currentStatus = receipt.status as ReceiptStatus;

  if (input.expectedStatus && input.expectedStatus !== currentStatus) {
    return {
      ok: false,
      code: "CONFLICT",
      latestStatus: currentStatus,
      error: `Status nota sudah berubah menjadi "${currentStatus}" oleh pengguna lain. Muat ulang dan periksa kembali.`,
    };
  }

  let staffPhone: string | null = null;
  if (receipt.staff_id) {
    const { data: staffRow } = await supabase
      .from("staff")
      .select("phone")
      .eq("org_id", input.orgId)
      .eq("id", receipt.staff_id)
      .maybeSingle();
    staffPhone = (staffRow?.phone as string | null | undefined) ?? null;
  }

  // Hitung ulang aturan audit saat menyetujui agar kondisi B-01 (over-budget) selalu akurat
  let hasOverBudgetFinding = false;
  let updatedFlag = receipt.flag as "green" | "yellow" | "red";

  if (input.action === "approve") {
    const freshAudit = await runAuditForReceipt(
      supabase,
      input.orgId,
      input.receiptId,
      { persistFindings: true },
    );
    hasOverBudgetFinding = freshAudit.findings.some((f) => f.ruleId === "B-01");
    updatedFlag = freshAudit.flag;
  } else {
    const { data: existingFindings } = await supabase
      .from("audit_findings")
      .select("rule_id")
      .eq("org_id", input.orgId)
      .eq("receipt_id", input.receiptId);
    hasOverBudgetFinding = ((existingFindings ?? []) as Array<{ rule_id: string }>).some(
      (f) => f.rule_id === "B-01",
    );
  }

  const decisionCheck = canMemberDecideReceipt({
    actorRole: input.actorRole as DecisionActorRole,
    actorPhone: input.actorPhone,
    staffPhone,
    currentStatus,
    action: input.action as HumanDecisionAction,
    hasOverBudgetFinding,
    reason: input.reason,
  });

  if (!decisionCheck.allowed) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: decisionCheck.error,
    };
  }

  const { error: updateError } = await supabase
    .from("receipts")
    .update({
      status: decisionCheck.nextStatus,
      flag: updatedFlag,
    })
    .eq("org_id", input.orgId)
    .eq("id", input.receiptId)
    .eq("status", currentStatus);

  if (updateError) {
    return {
      ok: false,
      code: "DB_ERROR",
      error: `Gagal menyimpan keputusan: ${updateError.message}`,
    };
  }

  const { error: logError } = await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: `decision_${input.action}`,
    entity_type: "receipt",
    entity_id: input.receiptId,
    before: {
      status: currentStatus,
      flag: receipt.flag,
    },
    after: {
      status: decisionCheck.nextStatus,
      flag: updatedFlag,
    },
    reason: decisionCheck.normalizedReason,
  });

  if (logError) {
    return {
      ok: false,
      code: "DB_ERROR",
      error: `Gagal mencatat jejak audit: ${logError.message}`,
    };
  }

  return {
    ok: true,
    nextStatus: decisionCheck.nextStatus,
    receiptTotalAmount:
      receipt.total_amount !== null ? Number(receipt.total_amount) : null,
    staffId: (receipt.staff_id as string | null) ?? null,
  };
}

/**
 * Eskalasi otomatis: klarifikasi tanpa jawaban > 24 jam pindah ke `needs_review`
 * saat dashboard dibuka (docs/AUDIT_RULES.md §4).
 */
export async function escalateStaleClarifications(
  supabase: SupabaseClient,
  orgId: string,
  now: Date = new Date(),
): Promise<number> {
  const cutoffIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const { data: staleReceipts, error } = await supabase
    .from("receipts")
    .select("id, status, updated_at")
    .eq("org_id", orgId)
    .eq("status", "needs_clarification")
    .lt("updated_at", cutoffIso);

  if (error || !staleReceipts || staleReceipts.length === 0) {
    return 0;
  }

  let escalated = 0;
  for (const row of staleReceipts as Array<{ id: string; status: ReceiptStatus }>) {
    const nextStatus = transitionReceiptStatus(row.status, "flag_for_review");
    const { error: updateErr } = await supabase
      .from("receipts")
      .update({ status: nextStatus })
      .eq("org_id", orgId)
      .eq("id", row.id)
      .eq("status", "needs_clarification");

    if (!updateErr) {
      await supabase.from("audit_logs").insert({
        org_id: orgId,
        actor_id: null,
        actor_type: "system",
        action: "escalate_stale_clarification",
        entity_type: "receipt",
        entity_id: row.id,
        before: { status: "needs_clarification" },
        after: { status: nextStatus },
        reason: "Klarifikasi staf melewati 24 jam tanpa jawaban",
      });
      escalated += 1;
    }
  }

  return escalated;
}

export const UpdateReceiptFieldsSchema = z.object({
  orgId: z.string().min(1),
  receiptId: z.string().min(1),
  actorUserId: z.string().min(1),
  vendorName: z.string().trim().max(200).nullable(),
  receiptNumber: z.string().trim().max(100).nullable(),
  docDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD")
    .nullable(),
  costCenterId: z.string().uuid().nullable(),
  category: z.string().trim().max(100).nullable(),
  totalAmount: z.number().int().min(0).nullable(),
  paymentMethod: z
    .enum(["cash", "transfer", "card", "ewallet", "other"])
    .nullable(),
  reason: z.string().trim().min(1, "Alasan koreksi wajib diisi."),
});

export async function updateReceiptFields(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof UpdateReceiptFieldsSchema>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = UpdateReceiptFieldsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data koreksi tidak valid.",
    };
  }

  const input = parsed.data;

  const { data: beforeRow, error: fetchError } = await supabase
    .from("receipts")
    .select(
      "id, vendor_id, receipt_number, doc_date, cost_center_id, category, total_amount, payment_method, status, flag",
    )
    .eq("org_id", input.orgId)
    .eq("id", input.receiptId)
    .maybeSingle();

  if (fetchError || !beforeRow) {
    return { ok: false, error: "Nota tidak ditemukan." };
  }

  if (beforeRow.status === "approved" || beforeRow.status === "rejected") {
    return {
      ok: false,
      error: "Nota yang sudah disetujui atau ditolak tidak dapat diubah.",
    };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, input.orgId, [
    beforeRow.doc_date as string | null,
    input.docDate,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  let vendorId = beforeRow.vendor_id as string | null;
  if (input.vendorName && input.vendorName.trim().length > 0) {
    const normalized = normalizeVendorName(input.vendorName);
    const { data: existingVendor } = await supabase
      .from("vendors")
      .select("id")
      .eq("org_id", input.orgId)
      .eq("normalized_name", normalized)
      .limit(1)
      .maybeSingle();

    if (existingVendor?.id) {
      vendorId = existingVendor.id as string;
    } else {
      const { data: createdVendor, error: vendorErr } = await supabase
        .from("vendors")
        .insert({
          org_id: input.orgId,
          name: input.vendorName.trim(),
          normalized_name: normalized,
          aliases: [],
        })
        .select("id")
        .single();
      if (vendorErr || !createdVendor) {
        return { ok: false, error: "Gagal menyimpan nama vendor baru." };
      }
      vendorId = createdVendor.id as string;
    }
  }

  const patch = {
    vendor_id: vendorId,
    receipt_number: input.receiptNumber || null,
    doc_date: input.docDate,
    cost_center_id: input.costCenterId,
    category: input.category || null,
    total_amount: input.totalAmount,
    payment_method: input.paymentMethod,
  };

  const { error: updateErr } = await supabase
    .from("receipts")
    .update(patch)
    .eq("org_id", input.orgId)
    .eq("id", input.receiptId);

  if (updateErr) {
    return { ok: false, error: `Gagal memperbarui nota: ${updateErr.message}` };
  }

  // Hitung ulang aturan audit setelah koreksi data
  const auditRes = await runAuditForReceipt(
    supabase,
    input.orgId,
    input.receiptId,
    { persistFindings: true },
  );

  await supabase
    .from("receipts")
    .update({
      flag: auditRes.flag,
      duplicate_of: auditRes.duplicateOf,
    })
    .eq("org_id", input.orgId)
    .eq("id", input.receiptId);

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "edit_receipt",
    entity_type: "receipt",
    entity_id: input.receiptId,
    before: {
      vendor_id: beforeRow.vendor_id,
      receipt_number: beforeRow.receipt_number,
      doc_date: beforeRow.doc_date,
      cost_center_id: beforeRow.cost_center_id,
      category: beforeRow.category,
      total_amount: beforeRow.total_amount,
      payment_method: beforeRow.payment_method,
      flag: beforeRow.flag,
    },
    after: {
      ...patch,
      flag: auditRes.flag,
    },
    reason: input.reason,
  });

  return { ok: true };
}

export const UpsertBudgetSchema = z.object({
  orgId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  budgetId: z.string().uuid().optional(),
  costCenterId: z.string().uuid("Pilih trip atau vila yang valid."),
  category: z.string().trim().min(1, "Kategori anggaran wajib diisi.").max(80),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format bulan harus YYYY-MM")
    .nullable(),
  amount: z.number().int().min(0, "Anggaran tidak boleh negatif."),
  reason: z.string().trim().min(1, "Alasan perubahan anggaran wajib diisi."),
});

export async function upsertBudget(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof UpsertBudgetSchema>,
): Promise<{ ok: true; budgetId: string } | { ok: false; error: string }> {
  const parsed = UpsertBudgetSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data anggaran tidak valid.",
    };
  }

  const input = parsed.data;
  if (input.actorRole !== "owner") {
    return {
      ok: false,
      error: "Hanya Pemilik Usaha yang dapat menambah atau mengubah anggaran.",
    };
  }

  const normalizedCategory = normalizeCategoryKey(input.category);

  if (input.budgetId) {
    const { data: beforeRow } = await supabase
      .from("budgets")
      .select("id, cost_center_id, category, month, amount")
      .eq("org_id", input.orgId)
      .eq("id", input.budgetId)
      .maybeSingle();

    if (!beforeRow) {
      return { ok: false, error: "Pos anggaran tidak ditemukan." };
    }

    const periodCheck = await ensurePeriodOpenForDates(supabase, input.orgId, [
      beforeRow.month as string | null,
      input.month,
    ]);
    if (!periodCheck.allowed) {
      return { ok: false, error: periodCheck.error };
    }

    const { error: updateErr } = await supabase
      .from("budgets")
      .update({
        amount: input.amount,
      })
      .eq("org_id", input.orgId)
      .eq("id", input.budgetId);

    if (updateErr) {
      return { ok: false, error: `Gagal memperbarui anggaran: ${updateErr.message}` };
    }

    await supabase.from("audit_logs").insert({
      org_id: input.orgId,
      actor_id: input.actorUserId,
      actor_type: "member",
      action: "update_budget",
      entity_type: "budget",
      entity_id: input.budgetId,
      before: { amount: beforeRow.amount },
      after: { amount: input.amount },
      reason: input.reason,
    });

    return { ok: true, budgetId: input.budgetId };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, input.orgId, [
    input.month,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const { data: created, error: insertErr } = await supabase
    .from("budgets")
    .insert({
      org_id: input.orgId,
      cost_center_id: input.costCenterId,
      category: normalizedCategory,
      month: input.month,
      amount: input.amount,
    })
    .select("id")
    .single();

  if (insertErr || !created) {
    if (insertErr?.code === "23505") {
      return {
        ok: false,
        error: "Pos anggaran untuk trip/vila, kategori, dan bulan tersebut sudah ada.",
      };
    }
    return {
      ok: false,
      error: `Gagal menambah anggaran: ${insertErr?.message ?? "kesalahan database"}`,
    };
  }

  const newId = created.id as string;

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "create_budget",
    entity_type: "budget",
    entity_id: newId,
    before: null,
    after: {
      cost_center_id: input.costCenterId,
      category: normalizedCategory,
      month: input.month,
      amount: input.amount,
    },
    reason: input.reason,
  });

  return { ok: true, budgetId: newId };
}

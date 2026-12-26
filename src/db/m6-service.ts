import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizeItemName, normalizeUnit } from "@/ai/normalize";
import {
  assertPeriodOpen,
  buildPeriodClosingChecklist,
  canClosePeriod,
  canDownloadInvoicePdf,
  extractPeriodMonth,
  isValidPeriodMonth,
  type PeriodActorRole,
  type PeriodStatus,
} from "@/domain/periods";
import type { InvoiceStatus, InvoiceType } from "@/domain/reconciliation";
import {
  buildInvoicePdfFilename,
  generateInvoicePdfBuffer,
} from "@/lib/invoice-pdf";

export interface M6ServiceResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  httpStatus?: number;
}

/**
 * Mengambil himpunan bulan (`YYYY-MM`) yang sudah berstatus `closed` pada organisasi.
 */
export async function getClosedPeriodMonths(
  supabase: SupabaseClient,
  orgId: string,
): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("periods")
    .select("month")
    .eq("org_id", orgId)
    .eq("status", "closed");

  if (error) {
    throw new Error(`Gagal memeriksa status periode: ${error.message}`);
  }

  const closed = new Set<string>();
  for (const row of (data ?? []) as Array<{ month: string }>) {
    if (row.month) closed.add(row.month);
  }
  return closed;
}

/**
 * Memastikan bulan (atau tanggal ISO `YYYY-MM-DD`) berada pada periode yang masih terbuka.
 */
export async function ensurePeriodOpenForDates(
  supabase: SupabaseClient,
  orgId: string,
  datesOrMonths: Array<string | null | undefined>,
): Promise<{ allowed: true } | { allowed: false; error: string }> {
  const candidateMonths = new Set<string>();
  for (const raw of datesOrMonths) {
    if (!raw) continue;
    if (isValidPeriodMonth(raw)) {
      candidateMonths.add(raw.trim());
    } else {
      const extracted = extractPeriodMonth(raw);
      if (extracted) candidateMonths.add(extracted);
    }
  }

  if (candidateMonths.size === 0) {
    return { allowed: true };
  }

  const closedMonths = await getClosedPeriodMonths(supabase, orgId);
  for (const month of candidateMonths) {
    const check = assertPeriodOpen(month, closedMonths);
    if (!check.allowed) {
      return check;
    }
  }

  return { allowed: true };
}

export const ClosePeriodInputSchema = z.object({
  orgId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format periode harus YYYY-MM."),
  reason: z.string().trim().max(300).optional(),
});

/**
 * F15: Menutup periode bulanan setelah daftar periksa periode tersebut bersih.
 * Hanya Pemilik Usaha (Owner) yang dapat menutup periode.
 */
export async function closePeriod(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof ClosePeriodInputSchema>,
): Promise<M6ServiceResult<{ periodId: string; month: string }>> {
  const parsed = ClosePeriodInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data tutup periode tidak valid.",
    };
  }

  const input = parsed.data;
  const normalizedReason =
    input.reason && input.reason.length > 0
      ? input.reason
      : `Tutup periode bulanan ${input.month}`;

  const [existingPeriodRes, receiptsRes, txnsRes, invoicesRes, matchesRes] =
    await Promise.all([
      supabase
        .from("periods")
        .select("id, month, status")
        .eq("org_id", input.orgId)
        .eq("month", input.month)
        .maybeSingle(),
      supabase
        .from("receipts")
        .select("id, status, total_amount, payment_method, doc_date, created_at")
        .eq("org_id", input.orgId),
      supabase
        .from("bank_transactions")
        .select("id, txn_date, description, debit, credit")
        .eq("org_id", input.orgId),
      supabase
        .from("invoices")
        .select("id, client_name, amount, status, issued_date")
        .eq("org_id", input.orgId),
      supabase
        .from("matches")
        .select("bank_transaction_id, receipt_id, invoice_id")
        .eq("org_id", input.orgId),
    ]);

  const existingPeriod = existingPeriodRes.data as {
    id: string;
    month: string;
    status: PeriodStatus;
  } | null;

  const currentStatus: PeriodStatus = existingPeriod?.status ?? "open";

  const checklist = buildPeriodClosingChecklist({
    month: input.month,
    receipts: (
      (receiptsRes.data ?? []) as Array<{
        id: string;
        status: string;
        total_amount: number | null;
        payment_method: string | null;
        doc_date: string | null;
        created_at: string;
      }>
    ).map((r) => ({
      id: r.id,
      status: r.status,
      totalAmount: r.total_amount !== null ? Number(r.total_amount) : null,
      vendorName: null,
      paymentMethod: r.payment_method,
      docDate: r.doc_date,
      createdAt: r.created_at,
    })),
    bankTransactions: (
      (txnsRes.data ?? []) as Array<{
        id: string;
        txn_date: string;
        description: string;
        debit: number;
        credit: number;
      }>
    ).map((b) => ({
      id: b.id,
      txnDate: b.txn_date,
      description: b.description,
      debit: Number(b.debit),
      credit: Number(b.credit),
    })),
    invoices: (
      (invoicesRes.data ?? []) as Array<{
        id: string;
        client_name: string;
        amount: number;
        status: InvoiceStatus;
        issued_date: string;
      }>
    ).map((inv) => ({
      id: inv.id,
      clientName: inv.client_name,
      amount: Number(inv.amount),
      status: inv.status,
      issuedDate: inv.issued_date,
    })),
    matches: (
      (matchesRes.data ?? []) as Array<{
        bank_transaction_id: string;
        receipt_id: string | null;
        invoice_id: string | null;
      }>
    ).map((m) => ({
      bankTransactionId: m.bank_transaction_id,
      receiptId: m.receipt_id ?? null,
      invoiceId: m.invoice_id ?? null,
    })),
  });

  const decision = canClosePeriod({
    actorRole: input.actorRole as PeriodActorRole,
    month: input.month,
    currentStatus,
    checklist,
  });

  if (!decision.allowed) {
    return { ok: false, error: decision.error };
  }

  const closedAt = new Date().toISOString();
  let periodId: string;

  if (existingPeriod) {
    const { error: updateError } = await supabase
      .from("periods")
      .update({
        status: "closed",
        closed_by: input.actorUserId,
        closed_at: closedAt,
      })
      .eq("org_id", input.orgId)
      .eq("id", existingPeriod.id);

    if (updateError) {
      return {
        ok: false,
        error: `Gagal menutup periode: ${updateError.message}`,
      };
    }
    periodId = existingPeriod.id;
  } else {
    const { data: created, error: insertError } = await supabase
      .from("periods")
      .insert({
        org_id: input.orgId,
        month: input.month,
        status: "closed",
        closed_by: input.actorUserId,
        closed_at: closedAt,
      })
      .select("id")
      .single();

    if (insertError || !created) {
      return {
        ok: false,
        error: `Gagal menyimpan penutupan periode: ${insertError?.message ?? "unknown"}`,
      };
    }
    periodId = created.id as string;
  }

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "close_period",
    entity_type: "period",
    entity_id: periodId,
    before: { month: input.month, status: currentStatus },
    after: { month: input.month, status: "closed", closed_at: closedAt },
    reason: normalizedReason,
  });

  return { ok: true, data: { periodId, month: input.month } };
}

interface InvoicePdfJoinRow {
  id: string;
  org_id: string;
  type: InvoiceType;
  client_name: string;
  amount: number;
  issued_date: string;
  status: InvoiceStatus;
  notes: string | null;
  cost_centers: { code: string; name: string } | null;
}

/**
 * F14: Menghasilkan buffer PDF untuk invoice yang sudah disetujui (`approved` atau `sent`).
 * Menolak invoice `draft` (403) dan invoice lintas organisasi (404).
 */
export async function generateApprovedInvoicePdf(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    companyName: string;
    actorUserId: string;
    invoiceId: string;
  },
): Promise<M6ServiceResult<{ buffer: Buffer; fileName: string }>> {
  const { data, error } = await supabase
    .from("invoices")
    .select(
      "id, org_id, type, client_name, amount, issued_date, status, notes, cost_centers(code, name)",
    )
    .eq("org_id", params.orgId)
    .eq("id", params.invoiceId)
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      httpStatus: 404,
      error: "Invoice tidak ditemukan.",
    };
  }

  const invoice = data as unknown as InvoicePdfJoinRow;
  const eligibility = canDownloadInvoicePdf(invoice.status);
  if (!eligibility.allowed) {
    return {
      ok: false,
      httpStatus: 403,
      error: eligibility.error,
    };
  }

  const costCenterCode = invoice.cost_centers?.code ?? "UMUM";
  const costCenterName = invoice.cost_centers?.name ?? "Trip / Vila";
  const buffer = generateInvoicePdfBuffer({
    invoiceId: invoice.id,
    companyName: params.companyName,
    clientName: invoice.client_name,
    costCenterCode,
    costCenterName,
    type: invoice.type,
    status: invoice.status as "approved" | "sent",
    amount: Number(invoice.amount),
    issuedDate: invoice.issued_date,
    notes: invoice.notes,
  });

  const fileName = buildInvoicePdfFilename({
    invoiceId: invoice.id,
    costCenterCode,
    issuedDate: invoice.issued_date,
  });

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "download_invoice_pdf",
    entity_type: "invoice",
    entity_id: invoice.id,
    before: null,
    after: { file_name: fileName, status: invoice.status },
    reason: `Unduh PDF invoice untuk ${invoice.client_name}`,
  });

  return { ok: true, data: { buffer, fileName } };
}

// ============================================================================
// OWNER SETTINGS SERVICES (/settings — demo tanpa ubah DB manual)
// ============================================================================

export const UpsertStaffSchema = z.object({
  orgId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  staffId: z.string().uuid().optional(),
  name: z.string().trim().min(2, "Nama staf minimal 2 karakter.").max(120),
  phone: z
    .string()
    .trim()
    .min(6, "Nomor telepon atau ID chat minimal 6 karakter.")
    .max(40),
  telegramUserId: z.string().trim().max(40).optional().nullable(),
  activeCostCenterId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().default(true),
  reason: z.string().trim().min(1, "Alasan perubahan wajib diisi.").max(300),
});

export async function upsertStaffMember(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof UpsertStaffSchema>,
): Promise<M6ServiceResult<{ staffId: string }>> {
  const parsed = UpsertStaffSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data staf tidak valid.",
    };
  }
  const input = parsed.data;
  if (input.actorRole !== "owner") {
    return {
      ok: false,
      error: "Hanya Pemilik Usaha yang dapat mengelola data staf lapangan.",
    };
  }

  const payload = {
    name: input.name,
    phone: input.phone,
    telegram_user_id: input.telegramUserId?.trim() || null,
    active_cost_center_id: input.activeCostCenterId ?? null,
    is_active: input.isActive,
  };

  if (input.staffId) {
    const { data: existing } = await supabase
      .from("staff")
      .select("id, name, phone, telegram_user_id, active_cost_center_id, is_active")
      .eq("org_id", input.orgId)
      .eq("id", input.staffId)
      .maybeSingle();

    if (!existing) {
      return { ok: false, error: "Data staf tidak ditemukan." };
    }

    const { error } = await supabase
      .from("staff")
      .update(payload)
      .eq("org_id", input.orgId)
      .eq("id", input.staffId);

    if (error) {
      return { ok: false, error: `Gagal memperbarui staf: ${error.message}` };
    }

    await supabase.from("audit_logs").insert({
      org_id: input.orgId,
      actor_id: input.actorUserId,
      actor_type: "member",
      action: "upsert_staff",
      entity_type: "staff",
      entity_id: input.staffId,
      before: existing,
      after: payload,
      reason: input.reason,
    });

    return { ok: true, data: { staffId: input.staffId } };
  }

  const { data: created, error } = await supabase
    .from("staff")
    .insert({ org_id: input.orgId, ...payload })
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: `Gagal menambah staf baru: ${error?.message ?? "unknown"}`,
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "upsert_staff",
    entity_type: "staff",
    entity_id: created.id,
    before: null,
    after: payload,
    reason: input.reason,
  });

  return { ok: true, data: { staffId: created.id as string } };
}

export const CreateCostCenterSchema = z.object({
  orgId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  type: z.enum(["trip", "villa"]),
  code: z
    .string()
    .trim()
    .min(2, "Kode minimal 2 karakter.")
    .max(30)
    .regex(/^[A-Za-z0-9-]+$/, "Kode hanya boleh huruf, angka, dan tanda hubung."),
  name: z.string().trim().min(2, "Nama trip/vila minimal 2 karakter.").max(120),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  reason: z.string().trim().min(1, "Alasan wajib diisi.").max(300),
});

export async function createCostCenter(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof CreateCostCenterSchema>,
): Promise<M6ServiceResult<{ costCenterId: string }>> {
  const parsed = CreateCostCenterSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data trip/vila tidak valid.",
    };
  }
  const input = parsed.data;
  if (input.actorRole !== "owner") {
    return {
      ok: false,
      error: "Hanya Pemilik Usaha yang dapat menambah trip atau vila.",
    };
  }

  const normalizedCode = input.code.toUpperCase();
  const payload = {
    org_id: input.orgId,
    type: input.type,
    code: normalizedCode,
    name: input.name,
    start_date: input.startDate ?? null,
    end_date: input.endDate ?? null,
    is_active: true,
  };

  const { data: created, error } = await supabase
    .from("cost_centers")
    .insert(payload)
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error:
        error?.code === "23505"
          ? `Kode "${normalizedCode}" sudah digunakan.`
          : `Gagal menambah trip/vila: ${error?.message ?? "unknown"}`,
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "create_cost_center",
    entity_type: "cost_center",
    entity_id: created.id,
    before: null,
    after: payload,
    reason: input.reason,
  });

  return { ok: true, data: { costCenterId: created.id as string } };
}

export const UpsertReferencePriceSchema = z.object({
  orgId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  itemName: z.string().trim().min(2, "Nama barang minimal 2 karakter.").max(120),
  unit: z.string().trim().min(1, "Satuan wajib diisi.").max(30),
  price: z.number().int().positive("Harga acuan harus lebih dari Rp0."),
  validFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berlaku harus YYYY-MM-DD."),
  reason: z
    .string()
    .trim()
    .min(1, "Alasan perubahan harga acuan wajib diisi.")
    .max(300),
});

export async function upsertReferencePrice(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof UpsertReferencePriceSchema>,
): Promise<M6ServiceResult<{ referencePriceId: string }>> {
  const parsed = UpsertReferencePriceSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data harga acuan tidak valid.",
    };
  }
  const input = parsed.data;
  if (input.actorRole !== "owner") {
    return {
      ok: false,
      error: "Hanya Pemilik Usaha yang dapat mengubah harga acuan.",
    };
  }

  const normalizedName = normalizeItemName(input.itemName);
  const normalizedUnit = normalizeUnit(input.unit);
  if (!normalizedName) {
    return { ok: false, error: "Nama barang tidak valid." };
  }

  const payload = {
    org_id: input.orgId,
    normalized_name: normalizedName,
    unit: normalizedUnit,
    price: input.price,
    valid_from: input.validFrom,
  };

  const { data: created, error } = await supabase
    .from("reference_prices")
    .insert(payload)
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: `Gagal menyimpan harga acuan: ${error?.message ?? "unknown"}`,
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "upsert_reference_price",
    entity_type: "reference_price",
    entity_id: created.id,
    before: null,
    after: payload,
    reason: input.reason,
  });

  return { ok: true, data: { referencePriceId: created.id as string } };
}

export const UpdateAuditThresholdsSchema = z.object({
  orgId: z.string().min(1),
  actorUserId: z.string().min(1),
  actorRole: z.enum(["owner", "finance"]),
  settings: z
    .object({
      markup_warn_pct: z.number().min(1).max(200),
      markup_red_pct: z.number().min(1).max(500),
      markup_min_diff_idr: z.number().int().min(0),
      budget_info_pct: z.number().min(1).max(100),
      budget_warn_pct: z.number().min(1).max(100),
      budget_red_pct: z.number().min(1).max(200),
      min_confidence: z.number().min(0.1).max(1),
      high_value_threshold_idr: z.number().int().min(0),
      phash_max_distance: z.number().int().min(0).max(32),
      max_receipt_age_days: z.number().int().min(1).max(365),
    })
    .refine((s) => s.markup_red_pct >= s.markup_warn_pct, {
      message: "Ambang markup Risiko Tinggi harus >= ambang Perlu Cek.",
    })
    .refine(
      (s) =>
        s.budget_red_pct >= s.budget_warn_pct &&
        s.budget_warn_pct >= s.budget_info_pct,
      {
        message: "Urutan ambang anggaran harus info <= perlu cek <= risiko tinggi.",
      },
    ),
  reason: z
    .string()
    .trim()
    .min(1, "Alasan perubahan ambang audit wajib diisi.")
    .max(300),
});

export async function updateAuditThresholds(
  supabase: SupabaseClient,
  rawInput: z.infer<typeof UpdateAuditThresholdsSchema>,
): Promise<M6ServiceResult> {
  const parsed = UpdateAuditThresholdsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data ambang audit tidak valid.",
    };
  }
  const input = parsed.data;
  if (input.actorRole !== "owner") {
    return {
      ok: false,
      error: "Hanya Pemilik Usaha yang dapat mengubah ambang audit.",
    };
  }

  const { data: existingOrg } = await supabase
    .from("organizations")
    .select("id, settings")
    .eq("id", input.orgId)
    .maybeSingle();

  if (!existingOrg) {
    return { ok: false, error: "Organisasi tidak ditemukan." };
  }

  const { error } = await supabase
    .from("organizations")
    .update({ settings: input.settings })
    .eq("id", input.orgId);

  if (error) {
    return {
      ok: false,
      error: `Gagal menyimpan ambang audit: ${error.message}`,
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: input.orgId,
    actor_id: input.actorUserId,
    actor_type: "member",
    action: "update_audit_thresholds",
    entity_type: "organization",
    entity_id: input.orgId,
    before: existingOrg.settings ?? null,
    after: input.settings,
    reason: input.reason,
  });

  return { ok: true };
}

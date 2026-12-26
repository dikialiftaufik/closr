import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { ensurePeriodOpenForDates } from "@/db/m6-service";
import {
  canTransitionInvoiceStatus,
  parseBankCsvRows,
  type BankCsvColumnMapping,
  type BankCsvRowError,
  type InvoiceStatus,
} from "@/domain/reconciliation";

export const createInvoiceSchema = z.object({
  costCenterId: z.string().uuid("Pilih trip atau vila yang valid."),
  type: z.enum(["dp", "settlement", "addon"], {
    message: "Jenis invoice tidak valid.",
  }),
  clientName: z
    .string()
    .trim()
    .min(2, "Nama klien minimal 2 karakter.")
    .max(150, "Nama klien maksimal 150 karakter."),
  amount: z
    .number()
    .int("Nominal harus bilangan bulat rupiah.")
    .positive("Nominal invoice harus lebih dari Rp0."),
  issuedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD."),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const bankCsvMappingSchema = z.object({
  dateColumn: z.string().min(1, "Pilih kolom tanggal."),
  descriptionColumn: z.string().min(1, "Pilih kolom keterangan."),
  debitColumn: z.string().min(1, "Pilih kolom debit."),
  creditColumn: z.string().min(1, "Pilih kolom kredit."),
  balanceColumn: z.string().optional().nullable(),
});

export const confirmMatchSchema = z
  .object({
    bankTransactionId: z.string().uuid(),
    receiptId: z.string().uuid().nullable(),
    invoiceId: z.string().uuid().nullable(),
  })
  .refine(
    (d) =>
      (d.receiptId !== null && d.invoiceId === null) ||
      (d.receiptId === null && d.invoiceId !== null),
    "Pilih tepat satu nota atau satu invoice untuk dipasangkan.",
  );

export interface ServiceResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  rowErrors?: BankCsvRowError[];
}

export async function createInvoice(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    input: z.infer<typeof createInvoiceSchema>;
  },
): Promise<ServiceResult<{ id: string }>> {
  const parsed = createInvoiceSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Data invoice tidak valid.",
    };
  }

  const { data: costCenter } = await supabase
    .from("cost_centers")
    .select("id")
    .eq("org_id", params.orgId)
    .eq("id", parsed.data.costCenterId)
    .maybeSingle();

  if (!costCenter) {
    return { ok: false, error: "Trip atau vila tidak ditemukan." };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, params.orgId, [
    parsed.data.issuedDate,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const { data: created, error } = await supabase
    .from("invoices")
    .insert({
      org_id: params.orgId,
      cost_center_id: parsed.data.costCenterId,
      type: parsed.data.type,
      client_name: parsed.data.clientName,
      amount: parsed.data.amount,
      issued_date: parsed.data.issuedDate,
      status: "draft",
      notes: parsed.data.notes ?? null,
    })
    .select("id, cost_center_id, type, client_name, amount, issued_date, status")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message ?? "Gagal menyimpan invoice.",
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "create_invoice",
    entity_type: "invoice",
    entity_id: created.id,
    before: null,
    after: created,
    reason: `Catat invoice ${parsed.data.type} untuk ${parsed.data.clientName}`,
  });

  return { ok: true, data: { id: created.id as string } };
}

export async function transitionInvoiceStatus(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    invoiceId: string;
    nextStatus: InvoiceStatus;
  },
): Promise<ServiceResult> {
  const { data: existing, error: fetchError } = await supabase
    .from("invoices")
    .select("id, status, client_name, amount, type, issued_date")
    .eq("org_id", params.orgId)
    .eq("id", params.invoiceId)
    .maybeSingle();

  if (fetchError || !existing) {
    return { ok: false, error: "Invoice tidak ditemukan." };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, params.orgId, [
    existing.issued_date as string | null,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const currentStatus = existing.status as InvoiceStatus;
  if (!canTransitionInvoiceStatus(currentStatus, params.nextStatus)) {
    return {
      ok: false,
      error: `Status invoice tidak bisa diubah dari "${currentStatus}" ke "${params.nextStatus}".`,
    };
  }

  const { error: updateError } = await supabase
    .from("invoices")
    .update({ status: params.nextStatus })
    .eq("org_id", params.orgId)
    .eq("id", params.invoiceId);

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  const action =
    params.nextStatus === "approved" ? "approve_invoice" : "send_invoice";

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action,
    entity_type: "invoice",
    entity_id: params.invoiceId,
    before: { status: currentStatus },
    after: { status: params.nextStatus },
    reason:
      params.nextStatus === "approved"
        ? `Setujui invoice ${existing.client_name}`
        : `Tandai invoice ${existing.client_name} terkirim`,
  });

  return { ok: true };
}

export async function importBankTransactionsFromCsv(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    rawRows: Array<Record<string, string | undefined>>;
    mapping: BankCsvColumnMapping;
    batchName: string;
  },
): Promise<ServiceResult<{ importedCount: number; batchId: string }>> {
  const mappingParsed = bankCsvMappingSchema.safeParse(params.mapping);
  if (!mappingParsed.success) {
    return {
      ok: false,
      error: mappingParsed.error.issues[0]?.message ?? "Pemetaan kolom CSV tidak valid.",
    };
  }

  const parsedCsv = parseBankCsvRows(params.rawRows, mappingParsed.data);
  if (parsedCsv.errors.length > 0) {
    return {
      ok: false,
      error: `Ditemukan ${parsedCsv.errors.length} baris bermasalah pada file CSV.`,
      rowErrors: parsedCsv.errors,
    };
  }

  if (parsedCsv.rows.length === 0) {
    return {
      ok: false,
      error: "File CSV tidak memiliki baris mutasi yang dapat diimpor.",
    };
  }

  const periodCheck = await ensurePeriodOpenForDates(
    supabase,
    params.orgId,
    parsedCsv.rows.map((r) => r.txnDate),
  );
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const batchId = `${params.batchName.slice(0, 40)}-${Date.now()}`;
  const insertRows = parsedCsv.rows.map((r) => ({
    org_id: params.orgId,
    txn_date: r.txnDate,
    description: r.description,
    debit: r.debit,
    credit: r.credit,
    balance: r.balance,
    import_batch: batchId,
  }));

  const { data: inserted, error } = await supabase
    .from("bank_transactions")
    .insert(insertRows)
    .select("id");

  if (error || !inserted) {
    return {
      ok: false,
      error: error?.message ?? "Gagal menyimpan mutasi bank.",
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "import_bank_csv",
    entity_type: "bank_import_batch",
    entity_id: (inserted[0]?.id as string) ?? params.actorUserId,
    before: null,
    after: { batchId, count: inserted.length },
    reason: `Impor ${inserted.length} baris mutasi CSV`,
  });

  return {
    ok: true,
    data: { importedCount: inserted.length, batchId },
  };
}

export async function confirmReconciliationMatch(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    bankTransactionId: string;
    receiptId: string | null;
    invoiceId: string | null;
  },
): Promise<ServiceResult<{ matchId: string }>> {
  const parsed = confirmMatchSchema.safeParse({
    bankTransactionId: params.bankTransactionId,
    receiptId: params.receiptId,
    invoiceId: params.invoiceId,
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Pasangan rekonsiliasi tidak valid.",
    };
  }

  const { data: bankTxn } = await supabase
    .from("bank_transactions")
    .select("id, debit, credit, txn_date")
    .eq("org_id", params.orgId)
    .eq("id", parsed.data.bankTransactionId)
    .maybeSingle();

  if (!bankTxn) {
    return { ok: false, error: "Mutasi bank tidak ditemukan." };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, params.orgId, [
    bankTxn.txn_date as string | null,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const { data: existingMatch } = await supabase
    .from("matches")
    .select("id")
    .eq("org_id", params.orgId)
    .eq("bank_transaction_id", parsed.data.bankTransactionId)
    .maybeSingle();

  if (existingMatch) {
    return { ok: false, error: "Mutasi bank ini sudah dipasangkan." };
  }

  if (parsed.data.receiptId) {
    const { data: existingReceiptMatch } = await supabase
      .from("matches")
      .select("id")
      .eq("org_id", params.orgId)
      .eq("receipt_id", parsed.data.receiptId)
      .maybeSingle();

    if (existingReceiptMatch) {
      return { ok: false, error: "Nota ini sudah dipasangkan dengan mutasi lain." };
    }
  }

  if (parsed.data.invoiceId) {
    const { data: existingInvoiceMatch } = await supabase
      .from("matches")
      .select("id")
      .eq("org_id", params.orgId)
      .eq("invoice_id", parsed.data.invoiceId)
      .maybeSingle();

    if (existingInvoiceMatch) {
      return { ok: false, error: "Invoice ini sudah dipasangkan dengan mutasi lain." };
    }
  }

  const { data: match, error } = await supabase
    .from("matches")
    .insert({
      org_id: params.orgId,
      bank_transaction_id: parsed.data.bankTransactionId,
      receipt_id: parsed.data.receiptId,
      invoice_id: parsed.data.invoiceId,
      confirmed_by: params.actorUserId,
      confirmed_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error || !match) {
    return {
      ok: false,
      error: error?.message ?? "Gagal mengonfirmasi pasangan rekonsiliasi.",
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "confirm_reconciliation_match",
    entity_type: "match",
    entity_id: match.id,
    before: null,
    after: {
      bankTransactionId: parsed.data.bankTransactionId,
      receiptId: parsed.data.receiptId,
      invoiceId: parsed.data.invoiceId,
    },
    reason: "Konfirmasi pasangan rekonsiliasi mutasi bank",
  });

  return { ok: true, data: { matchId: match.id as string } };
}

export async function removeReconciliationMatch(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    matchId: string;
  },
): Promise<ServiceResult> {
  const { data: existing } = await supabase
    .from("matches")
    .select("id, bank_transaction_id, receipt_id, invoice_id")
    .eq("org_id", params.orgId)
    .eq("id", params.matchId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Pasangan rekonsiliasi tidak ditemukan." };
  }

  const { data: linkedTxn } = await supabase
    .from("bank_transactions")
    .select("txn_date")
    .eq("org_id", params.orgId)
    .eq("id", existing.bank_transaction_id)
    .maybeSingle();

  const periodCheck = await ensurePeriodOpenForDates(supabase, params.orgId, [
    (linkedTxn?.txn_date as string | null | undefined) ?? null,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const { error } = await supabase
    .from("matches")
    .delete()
    .eq("org_id", params.orgId)
    .eq("id", params.matchId);

  if (error) {
    return { ok: false, error: error.message };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "unmatch_reconciliation",
    entity_type: "match",
    entity_id: params.matchId,
    before: existing,
    after: null,
    reason: "Batalkan pasangan rekonsiliasi mutasi bank",
  });

  return { ok: true };
}

export async function markReceiptAsCash(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    receiptId: string;
  },
): Promise<ServiceResult> {
  const { data: existing } = await supabase
    .from("receipts")
    .select("id, payment_method, doc_date")
    .eq("org_id", params.orgId)
    .eq("id", params.receiptId)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Nota tidak ditemukan." };
  }

  const periodCheck = await ensurePeriodOpenForDates(supabase, params.orgId, [
    existing.doc_date as string | null,
  ]);
  if (!periodCheck.allowed) {
    return { ok: false, error: periodCheck.error };
  }

  const { error } = await supabase
    .from("receipts")
    .update({ payment_method: "cash" })
    .eq("org_id", params.orgId)
    .eq("id", params.receiptId);

  if (error) {
    return { ok: false, error: error.message };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "mark_receipt_cash",
    entity_type: "receipt",
    entity_id: params.receiptId,
    before: { payment_method: existing.payment_method },
    after: { payment_method: "cash" },
    reason: "Tandai pengeluaran sebagai tunai dari daftar rekonsiliasi",
  });

  return { ok: true };
}

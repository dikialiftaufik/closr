"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/db/auth";
import {
  confirmReconciliationMatch,
  createInvoice,
  importBankTransactionsFromCsv,
  markReceiptAsCash,
  removeReconciliationMatch,
  transitionInvoiceStatus,
} from "@/db/m4-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type {
  BankCsvColumnMapping,
  BankCsvRowError,
  InvoiceStatus,
  InvoiceType,
} from "@/domain/reconciliation";

export interface M4ActionResponse<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  rowErrors?: BankCsvRowError[];
}

export async function createInvoiceAction(input: {
  costCenterId: string;
  type: InvoiceType;
  clientName: string;
  amount: number;
  issuedDate: string;
  notes?: string | null;
}): Promise<M4ActionResponse<{ id: string }>> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await createInvoice(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    input,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/invoices");
  revalidatePath("/closing");
  revalidatePath("/reconciliation");
  revalidatePath("/audit");

  return { ok: true, data: res.data };
}

export async function transitionInvoiceStatusAction(input: {
  invoiceId: string;
  nextStatus: InvoiceStatus;
}): Promise<M4ActionResponse> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await transitionInvoiceStatus(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    invoiceId: input.invoiceId,
    nextStatus: input.nextStatus,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/invoices");
  revalidatePath("/closing");
  revalidatePath("/reconciliation");
  revalidatePath("/audit");

  return { ok: true };
}

export async function importBankCsvAction(input: {
  rawRows: Array<Record<string, string | undefined>>;
  mapping: BankCsvColumnMapping;
  batchName: string;
}): Promise<M4ActionResponse<{ importedCount: number; batchId: string }>> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await importBankTransactionsFromCsv(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    rawRows: input.rawRows,
    mapping: input.mapping,
    batchName: input.batchName,
  });

  if (!res.ok) {
    return { ok: false, error: res.error, rowErrors: res.rowErrors };
  }

  revalidatePath("/reconciliation");
  revalidatePath("/closing");
  revalidatePath("/audit");

  return { ok: true, data: res.data };
}

export async function confirmReconciliationMatchAction(input: {
  bankTransactionId: string;
  receiptId: string | null;
  invoiceId: string | null;
}): Promise<M4ActionResponse<{ matchId: string }>> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await confirmReconciliationMatch(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    bankTransactionId: input.bankTransactionId,
    receiptId: input.receiptId,
    invoiceId: input.invoiceId,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/reconciliation");
  revalidatePath("/closing");
  revalidatePath("/audit");

  return { ok: true, data: res.data };
}

export async function removeReconciliationMatchAction(input: {
  matchId: string;
}): Promise<M4ActionResponse> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await removeReconciliationMatch(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    matchId: input.matchId,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/reconciliation");
  revalidatePath("/closing");
  revalidatePath("/audit");

  return { ok: true };
}

export async function markReceiptAsCashAction(input: {
  receiptId: string;
}): Promise<M4ActionResponse> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await markReceiptAsCash(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    receiptId: input.receiptId,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/reconciliation");
  revalidatePath("/closing");
  revalidatePath("/receipts");
  revalidatePath(`/receipts/${input.receiptId}`);
  revalidatePath("/audit");

  return { ok: true };
}

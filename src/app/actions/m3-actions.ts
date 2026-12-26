"use server";

import { revalidatePath } from "next/cache";
import { getChannelAdapter } from "@/channels";
import { BOT_MESSAGES } from "@/channels/messages";
import {
  decideReceipt,
  updateReceiptFields,
  upsertBudget,
} from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { HumanDecisionAction } from "@/domain/approval";
import type { ReceiptStatus } from "@/domain/receipt-status";

export interface DecisionActionResponse {
  ok: boolean;
  error?: string;
  code?: string;
  latestStatus?: ReceiptStatus;
}

async function notifyStaffDecisionIfWithin24h(params: {
  orgId: string;
  staffId: string | null;
  action: HumanDecisionAction;
  totalAmount: number | null;
  reason: string;
}): Promise<void> {
  if (!params.staffId) return;
  if (params.action !== "approve" && params.action !== "request_revision") {
    return;
  }

  try {
    const supabase = await createServerSupabaseClient();
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: lastMsg } = await supabase
      .from("messages")
      .select("chat_id, created_at")
      .eq("org_id", params.orgId)
      .eq("staff_id", params.staffId)
      .gte("created_at", cutoffIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const chatId = (lastMsg?.chat_id as string | null | undefined) ?? null;
    if (!chatId) return;

    const adapter = getChannelAdapter();
    const text =
      params.action === "approve"
        ? BOT_MESSAGES.decisionApproved(params.totalAmount)
        : BOT_MESSAGES.decisionRevision(params.totalAmount, params.reason);

    await adapter.sendText(chatId, text);
  } catch {
    // Pengiriman notifikasi chat bersifat best-effort agar keputusan di dashboard tidak gagal.
  }
}

export async function decideReceiptAction(input: {
  receiptId: string;
  action: HumanDecisionAction;
  reason: string;
  expectedStatus?: ReceiptStatus;
}): Promise<DecisionActionResponse> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await decideReceipt(supabase, {
    orgId: auth.organization.id,
    receiptId: input.receiptId,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    actorPhone: auth.member.phone,
    action: input.action,
    reason: input.reason,
    expectedStatus: input.expectedStatus,
  });

  if (!res.ok) {
    return {
      ok: false,
      code: res.code,
      error: res.error,
      latestStatus: res.latestStatus,
    };
  }

  await notifyStaffDecisionIfWithin24h({
    orgId: auth.organization.id,
    staffId: res.staffId,
    action: input.action,
    totalAmount: res.receiptTotalAmount,
    reason: input.reason.trim(),
  });

  revalidatePath("/");
  revalidatePath("/review");
  revalidatePath("/receipts");
  revalidatePath(`/receipts/${input.receiptId}`);
  revalidatePath("/budgets");
  revalidatePath("/audit");

  return { ok: true };
}

export async function updateReceiptAction(input: {
  receiptId: string;
  vendorName: string | null;
  receiptNumber: string | null;
  docDate: string | null;
  costCenterId: string | null;
  category: string | null;
  totalAmount: number | null;
  paymentMethod: "cash" | "transfer" | "card" | "ewallet" | "other" | null;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await updateReceiptFields(supabase, {
    orgId: auth.organization.id,
    receiptId: input.receiptId,
    actorUserId: auth.userId,
    vendorName: input.vendorName,
    receiptNumber: input.receiptNumber,
    docDate: input.docDate,
    costCenterId: input.costCenterId,
    category: input.category,
    totalAmount: input.totalAmount,
    paymentMethod: input.paymentMethod,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/");
  revalidatePath("/review");
  revalidatePath("/receipts");
  revalidatePath(`/receipts/${input.receiptId}`);
  revalidatePath("/budgets");
  revalidatePath("/audit");

  return { ok: true };
}

export async function upsertBudgetAction(input: {
  budgetId?: string;
  costCenterId: string;
  category: string;
  month: string | null;
  amount: number;
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  const auth = await requireMember(["owner"]);
  const supabase = await createServerSupabaseClient();

  const res = await upsertBudget(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    budgetId: input.budgetId,
    costCenterId: input.costCenterId,
    category: input.category,
    month: input.month,
    amount: input.amount,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/");
  revalidatePath("/budgets");
  revalidatePath("/audit");

  return { ok: true };
}

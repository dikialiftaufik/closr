"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/db/auth";
import {
  closePeriod,
  createCostCenter,
  updateAuditThresholds,
  upsertReferencePrice,
  upsertStaffMember,
} from "@/db/m6-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { OrganizationSettings } from "@/db/types";

export interface M6ActionResponse<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function closePeriodAction(input: {
  month: string;
  reason?: string;
}): Promise<M6ActionResponse<{ periodId: string; month: string }>> {
  const auth = await requireMember(["owner"]);
  const supabase = await createServerSupabaseClient();

  const res = await closePeriod(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    month: input.month,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/closing");
  revalidatePath("/receipts");
  revalidatePath("/review");
  revalidatePath("/invoices");
  revalidatePath("/reconciliation");
  revalidatePath("/budgets");
  revalidatePath("/audit");

  return { ok: true, data: res.data };
}

export async function upsertStaffAction(input: {
  staffId?: string;
  name: string;
  phone: string;
  telegramUserId?: string | null;
  activeCostCenterId?: string | null;
  isActive: boolean;
  reason: string;
}): Promise<M6ActionResponse<{ staffId: string }>> {
  const auth = await requireMember(["owner"]);
  const supabase = await createServerSupabaseClient();

  const res = await upsertStaffMember(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    staffId: input.staffId,
    name: input.name,
    phone: input.phone,
    telegramUserId: input.telegramUserId ?? null,
    activeCostCenterId: input.activeCostCenterId ?? null,
    isActive: input.isActive,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/settings");
  revalidatePath("/audit");
  return { ok: true, data: res.data };
}

export async function createCostCenterAction(input: {
  type: "trip" | "villa";
  code: string;
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  reason: string;
}): Promise<M6ActionResponse<{ costCenterId: string }>> {
  const auth = await requireMember(["owner"]);
  const supabase = await createServerSupabaseClient();

  const res = await createCostCenter(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    type: input.type,
    code: input.code,
    name: input.name,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/settings");
  revalidatePath("/budgets");
  revalidatePath("/invoices");
  revalidatePath("/reports");
  revalidatePath("/audit");
  return { ok: true, data: res.data };
}

export async function upsertReferencePriceAction(input: {
  itemName: string;
  unit: string;
  price: number;
  validFrom: string;
  reason: string;
}): Promise<M6ActionResponse<{ referencePriceId: string }>> {
  const auth = await requireMember(["owner"]);
  const supabase = await createServerSupabaseClient();

  const res = await upsertReferencePrice(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    itemName: input.itemName,
    unit: input.unit,
    price: input.price,
    validFrom: input.validFrom,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/settings");
  revalidatePath("/audit");
  return { ok: true, data: res.data };
}

export async function updateAuditThresholdsAction(input: {
  settings: OrganizationSettings;
  reason: string;
}): Promise<M6ActionResponse> {
  const auth = await requireMember(["owner"]);
  const supabase = await createServerSupabaseClient();

  const res = await updateAuditThresholds(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    actorRole: auth.member.role,
    settings: input.settings,
    reason: input.reason,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/settings");
  revalidatePath("/");
  revalidatePath("/budgets");
  revalidatePath("/audit");
  return { ok: true };
}

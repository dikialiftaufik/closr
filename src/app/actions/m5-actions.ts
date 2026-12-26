"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/db/auth";
import {
  approveReportTemplate,
  generateReportPreview,
  type ParsedReportTemplate,
} from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { BuiltinReportType, TemplateMapping } from "@/domain/reports";
import type { ReportPreviewTable } from "@/lib/excel-reports";

export interface M5ActionResponse<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function approveTemplateMappingAction(input: {
  templateId: string;
  mapping: TemplateMapping;
}): Promise<M5ActionResponse<ParsedReportTemplate>> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await approveReportTemplate(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    templateId: input.templateId,
    mapping: input.mapping,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath("/templates");
  revalidatePath("/reports");
  revalidatePath("/audit");

  return { ok: true, data: res.data };
}

export async function previewReportAction(input: {
  source: "builtin" | "custom";
  builtinType?: BuiltinReportType;
  templateId?: string;
  period?: string | null;
  costCenterId?: string | null;
}): Promise<M5ActionResponse<ReportPreviewTable>> {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const res = await generateReportPreview(supabase, {
    orgId: auth.organization.id,
    companyName: auth.organization.name,
    source: input.source,
    builtinType: input.builtinType,
    templateId: input.templateId,
    period: input.period,
    costCenterId: input.costCenterId,
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  return { ok: true, data: res.data };
}

import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { suggestTemplateMappingWithGemini } from "@/ai/template-mapping";
import {
  BUILTIN_REPORT_META,
  MAX_TEMPLATE_FILE_BYTES,
  assertTemplateApproved,
  buildReportDataset,
  templateMappingSchema,
  type BuiltinReportType,
  type ReportCostCenterInput,
  type ReportInvoiceInput,
  type ReportReceiptInput,
  type TemplateMapping,
} from "@/domain/reports";
import {
  buildBuiltinReportTable,
  fillCustomXlsxTemplate,
  generateBuiltinReportCsv,
  generateBuiltinReportXlsx,
  inspectXlsxTemplate,
  type ReportPreviewTable,
} from "@/lib/excel-reports";
import {
  XLSX_MIME_TYPE,
  downloadTemplateFile,
  uploadTemplateFile,
} from "./storage";
import type { CostCenterType, InvoiceStatus, ReceiptStatus } from "./types";

export interface ParsedReportTemplate {
  id: string;
  org_id: string;
  name: string;
  file_path: string;
  mapping: TemplateMapping;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface ServiceResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

function parseStoredMapping(raw: unknown): TemplateMapping {
  const parsed = templateMappingSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }
  return {
    mode: "header",
    sheetName: "Sheet1",
    headerRowIndex: 1,
    detectedPlaceholders: [],
    columns: [],
    warnings: [],
  };
}

export async function listReportTemplates(
  supabase: SupabaseClient,
  orgId: string,
): Promise<ParsedReportTemplate[]> {
  const { data, error } = await supabase
    .from("report_templates")
    .select("id, org_id, name, file_path, mapping, approved_by, approved_at, created_at")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false });

  if (error || !data) {
    return [];
  }

  return data.map((row) => ({
    id: row.id as string,
    org_id: row.org_id as string,
    name: row.name as string,
    file_path: row.file_path as string,
    mapping: parseStoredMapping(row.mapping),
    approved_by: (row.approved_by as string | null) ?? null,
    approved_at: (row.approved_at as string | null) ?? null,
    created_at: row.created_at as string,
  }));
}

export async function getReportTemplateById(
  supabase: SupabaseClient,
  orgId: string,
  templateId: string,
): Promise<ParsedReportTemplate | null> {
  const { data, error } = await supabase
    .from("report_templates")
    .select("id, org_id, name, file_path, mapping, approved_by, approved_at, created_at")
    .eq("org_id", orgId)
    .eq("id", templateId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id as string,
    org_id: data.org_id as string,
    name: data.name as string,
    file_path: data.file_path as string,
    mapping: parseStoredMapping(data.mapping),
    approved_by: (data.approved_by as string | null) ?? null,
    approved_at: (data.approved_at as string | null) ?? null,
    created_at: data.created_at as string,
  };
}

export async function uploadReportTemplate(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    name: string;
    buffer: Buffer;
  },
): Promise<ServiceResult<ParsedReportTemplate>> {
  const cleanName = params.name.trim();
  if (!cleanName) {
    return { ok: false, error: "Nama template wajib diisi." };
  }

  if (params.buffer.byteLength === 0) {
    return { ok: false, error: "File template kosong." };
  }

  if (params.buffer.byteLength > MAX_TEMPLATE_FILE_BYTES) {
    return {
      ok: false,
      error: "Ukuran file template melebihi batas maksimal 2 MB.",
    };
  }

  const inspection = await inspectXlsxTemplate(params.buffer);
  if (!inspection.ok) {
    return { ok: false, error: inspection.error };
  }

  let mapping: TemplateMapping;
  if (inspection.mode === "placeholder") {
    mapping = {
      mode: "placeholder",
      sheetName: inspection.sheetName,
      headerRowIndex: null,
      detectedPlaceholders: inspection.detectedPlaceholders,
      columns: [],
      warnings: inspection.warnings,
    };
  } else {
    const aiResult = await suggestTemplateMappingWithGemini(inspection.headers);
    mapping = {
      mode: "header",
      sheetName: inspection.sheetName,
      headerRowIndex: inspection.headerRowIndex,
      detectedPlaceholders: [],
      columns: aiResult.columns,
      warnings: inspection.warnings,
    };
  }

  const templateId = crypto.randomUUID();
  let filePath: string;
  try {
    filePath = await uploadTemplateFile(
      supabase,
      params.orgId,
      templateId,
      params.buffer,
    );
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal menyimpan file template ke Storage.",
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("report_templates")
    .insert({
      id: templateId,
      org_id: params.orgId,
      name: cleanName,
      file_path: filePath,
      mapping,
      approved_by: null,
      approved_at: null,
    })
    .select("id, org_id, name, file_path, mapping, approved_by, approved_at, created_at")
    .single();

  if (insertError || !inserted) {
    return {
      ok: false,
      error: `Gagal menyimpan metadata template: ${insertError?.message ?? "unknown error"}`,
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "upload_report_template",
    entity_type: "report_template",
    entity_id: templateId,
    before: null,
    after: {
      name: cleanName,
      mode: mapping.mode,
      detected_placeholders: mapping.detectedPlaceholders.length,
      mapped_columns: mapping.columns.filter((c) => c.field !== null).length,
    },
    reason: null,
  });

  return {
    ok: true,
    data: {
      id: inserted.id as string,
      org_id: inserted.org_id as string,
      name: inserted.name as string,
      file_path: inserted.file_path as string,
      mapping: parseStoredMapping(inserted.mapping),
      approved_by: null,
      approved_at: null,
      created_at: inserted.created_at as string,
    },
  };
}

export async function approveReportTemplate(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorUserId: string;
    templateId: string;
    mapping: TemplateMapping;
  },
): Promise<ServiceResult<ParsedReportTemplate>> {
  const parsedMapping = templateMappingSchema.safeParse(params.mapping);
  if (!parsedMapping.success) {
    return {
      ok: false,
      error: "Format pemetaan kolom tidak valid.",
    };
  }

  if (
    parsedMapping.data.mode === "header" &&
    parsedMapping.data.columns.every((c) => c.field === null)
  ) {
    return {
      ok: false,
      error: "Minimal satu kolom header harus dipetakan sebelum disetujui.",
    };
  }

  const existing = await getReportTemplateById(
    supabase,
    params.orgId,
    params.templateId,
  );
  if (!existing) {
    return { ok: false, error: "Template tidak ditemukan." };
  }

  const approvedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await supabase
    .from("report_templates")
    .update({
      mapping: parsedMapping.data,
      approved_by: params.actorUserId,
      approved_at: approvedAt,
    })
    .eq("org_id", params.orgId)
    .eq("id", params.templateId)
    .select("id, org_id, name, file_path, mapping, approved_by, approved_at, created_at")
    .single();

  if (updateError || !updated) {
    return {
      ok: false,
      error: `Gagal menyetujui template: ${updateError?.message ?? "unknown error"}`,
    };
  }

  await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorUserId,
    actor_type: "member",
    action: "approve_report_template",
    entity_type: "report_template",
    entity_id: params.templateId,
    before: {
      approved_by: existing.approved_by,
      mapping: existing.mapping,
    },
    after: {
      approved_by: params.actorUserId,
      approved_at: approvedAt,
      mapping: parsedMapping.data,
    },
    reason: null,
  });

  return {
    ok: true,
    data: {
      id: updated.id as string,
      org_id: updated.org_id as string,
      name: updated.name as string,
      file_path: updated.file_path as string,
      mapping: parseStoredMapping(updated.mapping),
      approved_by: updated.approved_by as string,
      approved_at: updated.approved_at as string,
      created_at: updated.created_at as string,
    },
  };
}

export interface ReportSourceData {
  costCenters: ReportCostCenterInput[];
  receipts: ReportReceiptInput[];
  invoices: ReportInvoiceInput[];
  availablePeriods: string[];
}

export async function loadReportSourceData(
  supabase: SupabaseClient,
  orgId: string,
): Promise<ReportSourceData> {
  const [ccRes, receiptsRes, invoicesRes] = await Promise.all([
    supabase
      .from("cost_centers")
      .select("id, type, code, name")
      .eq("org_id", orgId)
      .order("code", { ascending: true }),
    supabase
      .from("receipts")
      .select(
        "id, receipt_number, doc_date, total_amount, category, coa_code, payment_method, status, cost_center_id, vendors(name), cost_centers(code, name, type), receipt_items(raw_name)",
      )
      .eq("org_id", orgId)
      .in("status", ["auto_recorded", "approved"]),
    supabase
      .from("invoices")
      .select(
        "id, cost_center_id, type, client_name, amount, issued_date, status, notes, cost_centers(code, name, type)",
      )
      .eq("org_id", orgId)
      .in("status", ["approved", "sent"]),
  ]);

  const costCenters: ReportCostCenterInput[] = (ccRes.data ?? []).map((row) => ({
    id: row.id as string,
    type: row.type as CostCenterType,
    code: row.code as string,
    name: row.name as string,
  }));

  const periodSet = new Set<string>();

  const receipts: ReportReceiptInput[] = (receiptsRes.data ?? []).map((row) => {
    const vendorRel = Array.isArray(row.vendors) ? row.vendors[0] : row.vendors;
    const ccRel = Array.isArray(row.cost_centers)
      ? row.cost_centers[0]
      : row.cost_centers;
    const itemsRel = Array.isArray(row.receipt_items) ? row.receipt_items : [];
    const docDate = (row.doc_date as string | null) ?? null;
    if (docDate && docDate.length >= 7) {
      periodSet.add(docDate.slice(0, 7));
    }

    const itemSummary = itemsRel
      .map((i) => (i as { raw_name?: string }).raw_name)
      .filter((s): s is string => Boolean(s))
      .slice(0, 3)
      .join(", ");

    return {
      id: row.id as string,
      receipt_number: (row.receipt_number as string | null) ?? null,
      doc_date: docDate,
      total_amount:
        row.total_amount !== null && row.total_amount !== undefined
          ? Number(row.total_amount)
          : null,
      category: (row.category as string | null) ?? null,
      coa_code: (row.coa_code as string | null) ?? null,
      payment_method: (row.payment_method as string | null) ?? null,
      status: row.status as ReceiptStatus,
      vendor_name: (vendorRel as { name?: string } | null)?.name ?? null,
      cost_center_id: (row.cost_center_id as string | null) ?? null,
      cost_center_code: (ccRel as { code?: string } | null)?.code ?? null,
      cost_center_name: (ccRel as { name?: string } | null)?.name ?? null,
      cost_center_type:
        ((ccRel as { type?: CostCenterType } | null)?.type as
          | CostCenterType
          | undefined) ?? null,
      description: itemSummary || null,
    };
  });

  const invoices: ReportInvoiceInput[] = (invoicesRes.data ?? []).map((row) => {
    const ccRel = Array.isArray(row.cost_centers)
      ? row.cost_centers[0]
      : row.cost_centers;
    const issuedDate = row.issued_date as string;
    if (issuedDate && issuedDate.length >= 7) {
      periodSet.add(issuedDate.slice(0, 7));
    }

    return {
      id: row.id as string,
      cost_center_id: row.cost_center_id as string,
      cost_center_code: (ccRel as { code?: string } | null)?.code ?? null,
      cost_center_name: (ccRel as { name?: string } | null)?.name ?? null,
      cost_center_type:
        ((ccRel as { type?: CostCenterType } | null)?.type as
          | CostCenterType
          | undefined) ?? null,
      type: row.type as "dp" | "settlement" | "addon",
      client_name: row.client_name as string,
      amount: Number(row.amount),
      issued_date: issuedDate,
      status: row.status as InvoiceStatus,
      notes: (row.notes as string | null) ?? null,
    };
  });

  const availablePeriods = Array.from(periodSet).sort((a, b) =>
    b.localeCompare(a),
  );

  return { costCenters, receipts, invoices, availablePeriods };
}

export interface ReportRequestParams {
  source: "builtin" | "custom";
  builtinType?: BuiltinReportType;
  templateId?: string;
  period?: string | null;
  costCenterId?: string | null;
}

export async function generateReportPreview(
  supabase: SupabaseClient,
  params: ReportRequestParams & {
    orgId: string;
    companyName: string;
  },
): Promise<ServiceResult<ReportPreviewTable>> {
  const sourceData = await loadReportSourceData(supabase, params.orgId);

  if (params.source === "builtin") {
    const reportType = params.builtinType ?? "expense_by_category";
    const meta = BUILTIN_REPORT_META[reportType];
    const dataset = buildReportDataset({
      companyName: params.companyName,
      period: params.period,
      costCenterId: params.costCenterId,
      costCenterType: meta.costCenterFilterType ?? null,
      costCenters: sourceData.costCenters,
      receipts: sourceData.receipts,
      invoices: sourceData.invoices,
    });

    const table = buildBuiltinReportTable({
      reportType,
      dataset,
      costCenters: sourceData.costCenters,
      receipts: sourceData.receipts,
      invoices: sourceData.invoices,
      period: params.period,
      costCenterId: params.costCenterId,
    });

    return { ok: true, data: table.preview };
  }

  if (!params.templateId) {
    return { ok: false, error: "Template perusahaan belum dipilih." };
  }

  const template = await getReportTemplateById(
    supabase,
    params.orgId,
    params.templateId,
  );
  if (!template) {
    return { ok: false, error: "Template perusahaan tidak ditemukan." };
  }

  const approvalCheck = assertTemplateApproved(template);
  if (!approvalCheck.ok) {
    return { ok: false, error: approvalCheck.error };
  }

  const dataset = buildReportDataset({
    companyName: params.companyName,
    period: params.period,
    costCenterId: params.costCenterId,
    costCenters: sourceData.costCenters,
    receipts: sourceData.receipts,
    invoices: sourceData.invoices,
  });

  try {
    const templateBuffer = await downloadTemplateFile(supabase, template.file_path);
    const { preview } = await fillCustomXlsxTemplate({
      templateBuffer,
      mapping: template.mapping,
      dataset,
    });
    return { ok: true, data: preview };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal menyusun pratinjau template.",
    };
  }
}

export async function exportReportFile(
  supabase: SupabaseClient,
  params: ReportRequestParams & {
    orgId: string;
    companyName: string;
    actorUserId: string;
    format: "xlsx" | "csv";
  },
): Promise<
  ServiceResult<{
    buffer: Buffer;
    contentType: string;
    fileName: string;
  }>
> {
  const sourceData = await loadReportSourceData(supabase, params.orgId);
  const periodSlug =
    params.period && params.period !== "all" ? params.period : "semua-periode";

  if (params.source === "builtin") {
    const reportType = params.builtinType ?? "expense_by_category";
    const meta = BUILTIN_REPORT_META[reportType];
    const dataset = buildReportDataset({
      companyName: params.companyName,
      period: params.period,
      costCenterId: params.costCenterId,
      costCenterType: meta.costCenterFilterType ?? null,
      costCenters: sourceData.costCenters,
      receipts: sourceData.receipts,
      invoices: sourceData.invoices,
    });

    if (params.format === "csv") {
      const csvText = generateBuiltinReportCsv({
        reportType,
        dataset,
        costCenters: sourceData.costCenters,
        receipts: sourceData.receipts,
        invoices: sourceData.invoices,
        period: params.period,
        costCenterId: params.costCenterId,
      });

      await supabase.from("audit_logs").insert({
        org_id: params.orgId,
        actor_id: params.actorUserId,
        actor_type: "member",
        action: "export_report",
        entity_type: "report",
        entity_id: params.orgId,
        before: null,
        after: {
          source: "builtin",
          report_type: reportType,
          format: "csv",
          period: periodSlug,
        },
        reason: null,
      });

      return {
        ok: true,
        data: {
          buffer: Buffer.from(`\uFEFF${csvText}`, "utf8"),
          contentType: "text/csv; charset=utf-8",
          fileName: `closr-${reportType}-${periodSlug}.csv`,
        },
      };
    }

    const xlsxBuffer = await generateBuiltinReportXlsx({
      reportType,
      dataset,
      costCenters: sourceData.costCenters,
      receipts: sourceData.receipts,
      invoices: sourceData.invoices,
      period: params.period,
      costCenterId: params.costCenterId,
    });

    await supabase.from("audit_logs").insert({
      org_id: params.orgId,
      actor_id: params.actorUserId,
      actor_type: "member",
      action: "export_report",
      entity_type: "report",
      entity_id: params.orgId,
      before: null,
      after: {
        source: "builtin",
        report_type: reportType,
        format: "xlsx",
        period: periodSlug,
      },
      reason: null,
    });

    return {
      ok: true,
      data: {
        buffer: xlsxBuffer,
        contentType: XLSX_MIME_TYPE,
        fileName: `closr-${reportType}-${periodSlug}.xlsx`,
      },
    };
  }

  // Custom template (selalu .xlsx)
  if (!params.templateId) {
    return { ok: false, error: "Template perusahaan belum dipilih." };
  }

  const template = await getReportTemplateById(
    supabase,
    params.orgId,
    params.templateId,
  );
  if (!template) {
    return { ok: false, error: "Template perusahaan tidak ditemukan." };
  }

  const approvalCheck = assertTemplateApproved(template);
  if (!approvalCheck.ok) {
    return { ok: false, error: approvalCheck.error };
  }

  const dataset = buildReportDataset({
    companyName: params.companyName,
    period: params.period,
    costCenterId: params.costCenterId,
    costCenters: sourceData.costCenters,
    receipts: sourceData.receipts,
    invoices: sourceData.invoices,
  });

  try {
    const templateBuffer = await downloadTemplateFile(supabase, template.file_path);
    const { buffer } = await fillCustomXlsxTemplate({
      templateBuffer,
      mapping: template.mapping,
      dataset,
    });

    const safeSlug = template.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "template";

    await supabase.from("audit_logs").insert({
      org_id: params.orgId,
      actor_id: params.actorUserId,
      actor_type: "member",
      action: "export_report",
      entity_type: "report_template",
      entity_id: template.id,
      before: null,
      after: {
        source: "custom",
        template_name: template.name,
        format: "xlsx",
        period: periodSlug,
      },
      reason: null,
    });

    return {
      ok: true,
      data: {
        buffer,
        contentType: XLSX_MIME_TYPE,
        fileName: `closr-${safeSlug}-${periodSlug}.xlsx`,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal mengisi salinan template perusahaan.",
    };
  }
}

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  extractReceiptWithGemini,
  extractTextExpenseWithGemini,
  ExtractionFailedError,
  type ExtractionResult,
} from "@/ai/extract";
import {
  mapPaymentMethod,
  normalizeItemName,
  normalizeUnit,
  normalizeVendorName,
} from "@/ai/normalize";
import {
  buildExtractionPromptV1,
  buildTextExpensePromptV1,
} from "@/ai/prompts";
import type { Extraction } from "@/ai/schemas";
import { BOT_MESSAGES, type BotCostCenterItem } from "@/channels/messages";
import type { ChannelAdapter, IncomingMessage } from "@/channels/types";
import { runAuditForReceipt } from "@/db/audit-service";
import { uploadReceiptFile } from "@/db/storage";
import {
  extractCostCenterCodeCandidate,
  parseClarificationDate,
} from "@/domain/clarification";
import {
  extractJakartaPeriodMonth,
  extractPeriodMonth,
  formatPeriodMonthLabel,
} from "@/domain/periods";
import {
  transitionReceiptStatus,
  type ReceiptStatus,
} from "@/domain/receipt-status";
import {
  looksLikeTextExpense,
  parseTextExpenseCommand,
} from "@/domain/text-expense";
import {
  compressReceiptImage,
  computeImagePhash,
  computeSha256,
  normalizeMediaMimeType,
  validateMediaFile,
  validateVoiceNoteFile,
} from "@/lib/media";

interface StaffRecord {
  id: string;
  org_id: string;
  name: string;
  phone?: string | null;
  active_cost_center_id: string | null;
  consent_at: string | null;
}

interface PendingReceiptRecord {
  id: string;
  org_id: string;
  status: ReceiptStatus;
  flag: "green" | "yellow" | "red";
  doc_date: string | null;
  total_amount: number | null;
  cost_center_id: string | null;
  vendor_id: string | null;
  extraction: Extraction | null;
  confidence: number | null;
}

export interface PipelineDeps {
  supabase: SupabaseClient;
  adapter: ChannelAdapter;
  extractFn?: (input: {
    buffer: Buffer;
    mimeType: string;
    caption?: string | null;
    prompt: string;
  }) => Promise<ExtractionResult<Extraction>>;
  extractTextFn?: (input: {
    text: string;
    prompt: string;
  }) => Promise<ExtractionResult<Extraction>>;
}

export interface PipelineResult {
  status:
    | "duplicate_ignored"
    | "unregistered_sender"
    | "first_greeting_only"
    | "processed"
    | "clarified"
    | "failed";
  receiptId?: string;
}

function maskSenderId(senderId: string): string {
  if (senderId.length <= 4) return "****";
  return `${"*".repeat(senderId.length - 4)}${senderId.slice(-4)}`;
}

async function findActiveStaff(
  supabase: SupabaseClient,
  incoming: IncomingMessage,
): Promise<StaffRecord | null> {
  if (incoming.channel === "telegram") {
    const { data, error } = await supabase
      .from("staff")
      .select("id, org_id, name, phone, active_cost_center_id, consent_at")
      .eq("is_active", true)
      .or(
        `telegram_user_id.eq.${incoming.senderId},phone.eq.tg:${incoming.senderId},phone.eq.${incoming.senderId}`,
      )
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new Error(`Gagal mencari staf Telegram: ${error.message}`);
    }
    return data as StaffRecord | null;
  }

  const { data, error } = await supabase
    .from("staff")
    .select("id, org_id, name, phone, active_cost_center_id, consent_at")
    .eq("is_active", true)
    .eq("phone", incoming.senderId)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal mencari staf: ${error.message}`);
  }
  return data as StaffRecord | null;
}

async function insertAuditLog(
  supabase: SupabaseClient,
  params: {
    orgId: string;
    actorId: string | null;
    actorType: "staff" | "system";
    action: string;
    entityId: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    reason?: string;
  },
): Promise<void> {
  const { error } = await supabase.from("audit_logs").insert({
    org_id: params.orgId,
    actor_id: params.actorId,
    actor_type: params.actorType,
    action: params.action,
    entity_type: "receipt",
    entity_id: params.entityId,
    before: params.before ?? null,
    after: params.after ?? null,
    reason: params.reason ?? null,
  });
  if (error) {
    throw new Error(`Gagal menulis jejak audit: ${error.message}`);
  }
}

async function resolveCostCenterByCode(
  supabase: SupabaseClient,
  orgId: string,
  code: string,
): Promise<{ id: string; code: string; name: string } | null> {
  const { data, error } = await supabase
    .from("cost_centers")
    .select("id, code, name")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .ilike("code", code.trim())
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal mencari trip/vila: ${error.message}`);
  }
  return data as { id: string; code: string; name: string } | null;
}

async function getCostCenterLabel(
  supabase: SupabaseClient,
  orgId: string,
  costCenterId: string,
): Promise<string> {
  const { data } = await supabase
    .from("cost_centers")
    .select("type, code, name")
    .eq("org_id", orgId)
    .eq("id", costCenterId)
    .maybeSingle();

  if (!data) return "Trip/Vila";
  const prefix = data.type === "villa" ? "Vila" : "Trip";
  return `${prefix} ${data.code}`;
}

async function findOrCreateVendor(
  supabase: SupabaseClient,
  orgId: string,
  rawVendorName: string | null,
): Promise<string | null> {
  if (!rawVendorName || !rawVendorName.trim()) return null;
  const normalized = normalizeVendorName(rawVendorName);
  if (!normalized) return null;

  const { data: existing } = await supabase
    .from("vendors")
    .select("id")
    .eq("org_id", orgId)
    .eq("normalized_name", normalized)
    .limit(1)
    .maybeSingle();

  if (existing?.id) return existing.id as string;

  const { data: created, error } = await supabase
    .from("vendors")
    .insert({
      org_id: orgId,
      name: rawVendorName.trim(),
      normalized_name: normalized,
      aliases: [],
    })
    .select("id")
    .single();

  if (error) {
    // Antisipasi race condition unique (org_id, normalized_name)
    if (error.code === "23505") {
      const { data: retry } = await supabase
        .from("vendors")
        .select("id")
        .eq("org_id", orgId)
        .eq("normalized_name", normalized)
        .limit(1)
        .maybeSingle();
      return (retry?.id as string | undefined) ?? null;
    }
    throw new Error(`Gagal menyimpan vendor: ${error.message}`);
  }

  return created.id as string;
}

async function findPendingReceiptForStaff(
  supabase: SupabaseClient,
  orgId: string,
  staffId: string,
): Promise<PendingReceiptRecord | null> {
  const { data, error } = await supabase
    .from("receipts")
    .select(
      "id, org_id, status, flag, doc_date, total_amount, cost_center_id, vendor_id, extraction, confidence",
    )
    .eq("org_id", orgId)
    .eq("staff_id", staffId)
    .in("status", ["needs_clarification", "revision_requested"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal mencari nota tertunda: ${error.message}`);
  }
  return data as PendingReceiptRecord | null;
}

const CASUAL_GREETING_PATTERN =
  /^(?:halo+|hai+|hi+|hello+|helo+|pagi|siang|sore|malam|selamat\s+(?:pagi|siang|sore|malam)|permisi|assalamu'?alaikum|p)[!.,?\s]*$/i;

const CASUAL_THANKS_PATTERN =
  /^(?:makasih+|terima\s*kasih+|thanks+|thank\s*you+|thx|oke+|ok+|okay+|siap+|baik+|mantap+|sip+)[!.,?\s]*$/i;

function normalizePhoneDigits(phone?: string | null): string {
  return (phone ?? "").replace(/\D/g, "");
}

async function listActiveCostCenters(
  supabase: SupabaseClient,
  orgId: string,
): Promise<BotCostCenterItem[]> {
  const { data } = await supabase
    .from("cost_centers")
    .select("id, code, name, type")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("code", { ascending: true });

  return (data ?? []) as BotCostCenterItem[];
}

async function findLinkedDashboardMember(
  supabase: SupabaseClient,
  orgId: string,
  staffPhone?: string | null,
): Promise<{ id: string; role: "owner" | "finance"; full_name: string } | null> {
  const targetDigits = normalizePhoneDigits(staffPhone);
  if (!targetDigits) return null;

  try {
    const { data, error } = await supabase
      .from("members")
      .select("id, role, full_name, phone")
      .eq("org_id", orgId);

    if (error || !data) return null;

    const matched = (
      data as Array<{
        id: string;
        role: "owner" | "finance";
        full_name: string;
        phone: string | null;
      }>
    ).find((m) => {
      const memberDigits = normalizePhoneDigits(m.phone);
      return memberDigits.length > 0 && memberDigits === targetDigits;
    });

    if (!matched) return null;
    return {
      id: matched.id,
      role: matched.role,
      full_name: matched.full_name,
    };
  } catch {
    return null;
  }
}

function parseSlashCommand(text: string): string | null {
  const firstToken = text.trim().split(/\s+/)[0] ?? "";
  if (!firstToken.startsWith("/")) return null;
  return firstToken.split("@")[0]?.toLowerCase() ?? null;
}

async function sendProcessingAck(
  adapter: ChannelAdapter,
  chatId: string,
  text: string,
  replyToMessageId?: string,
): Promise<string | null> {
  if (typeof adapter.editText !== "function") return null;
  try {
    const sentId = await adapter.sendText(chatId, text, replyToMessageId);
    return typeof sentId === "string" && sentId.length > 0 ? sentId : null;
  } catch {
    return null;
  }
}

async function deliverReply(
  adapter: ChannelAdapter,
  chatId: string,
  text: string,
  replyToMessageId?: string,
  ackMessageId?: string | null,
): Promise<void> {
  if (ackMessageId && typeof adapter.editText === "function") {
    try {
      await adapter.editText(chatId, ackMessageId, text);
      return;
    } catch {
      // Fallback kirim pesan baru jika pesan sementara gagal disunting.
    }
  }
  await adapter.sendText(chatId, text, replyToMessageId);
}

async function finalizeExtractedReceipt(params: {
  deps: PipelineDeps;
  staff: StaffRecord;
  incoming: IncomingMessage;
  messageId: string;
  receiptId: string;
  currentStatus: ReceiptStatus;
  extractionResult: ExtractionResult<Extraction>;
  captionOrText?: string | null;
  rawTextMeta?: string | null;
  isNonVisualSource: boolean;
  ackMessageId?: string | null;
}): Promise<PipelineResult> {
  const {
    deps,
    staff,
    incoming,
    messageId,
    receiptId,
    currentStatus,
    extractionResult,
    captionOrText,
    rawTextMeta,
    isNonVisualSource,
    ackMessageId,
  } = params;

  const { data: ext, model, promptVersion } = extractionResult;
  const extractionPayload = {
    ...ext,
    _meta: {
      model,
      prompt_version: promptVersion,
      ...(rawTextMeta ? { raw_text: rawTextMeta } : {}),
    },
  };

  if (ext.doc_type === "not_a_receipt") {
    const rejectedStatus = transitionReceiptStatus(currentStatus, "reject");
    await deps.supabase
      .from("receipts")
      .update({
        status: rejectedStatus,
        extraction: extractionPayload,
        confidence: ext.confidence,
      })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);

    await insertAuditLog(deps.supabase, {
      orgId: staff.org_id,
      actorId: null,
      actorType: "system",
      action: "reject_non_receipt",
      entityId: receiptId,
      after: { status: rejectedStatus },
      reason: "File atau pesan bukan bukti pengeluaran",
    });

    await deps.supabase
      .from("messages")
      .update({ processed_at: new Date().toISOString() })
      .eq("org_id", staff.org_id)
      .eq("id", messageId);

    await deliverReply(
      deps.adapter,
      incoming.chatId,
      BOT_MESSAGES.notAReceipt,
      incoming.providerMessageId,
      ackMessageId,
    );
    return { status: "processed", receiptId };
  }

  if (!ext.quality.is_readable || ext.total_amount === null) {
    const clarifyStatus = transitionReceiptStatus(
      currentStatus,
      "request_clarification",
    );
    await deps.supabase
      .from("receipts")
      .update({
        status: clarifyStatus,
        flag: "yellow",
        extraction: extractionPayload,
        confidence: ext.confidence,
        total_amount: null,
      })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);

    await deps.supabase.from("audit_findings").insert({
      org_id: staff.org_id,
      receipt_id: receiptId,
      rule_id: ext.total_amount === null ? "Q-01" : "Q-02",
      severity: "yellow",
      message: isNonVisualSource
        ? "Nominal pada pesan suara atau teks tidak terbaca"
        : "Foto nota atau total nominal tidak terbaca",
      evidence: { unreadable_fields: ext.unreadable_fields },
      can_staff_clarify: true,
    });

    await insertAuditLog(deps.supabase, {
      orgId: staff.org_id,
      actorId: null,
      actorType: "system",
      action: "request_retake",
      entityId: receiptId,
      after: { status: clarifyStatus, flag: "yellow" },
      reason: "Total atau bukti tidak terbaca",
    });

    await deps.supabase
      .from("messages")
      .update({ processed_at: new Date().toISOString() })
      .eq("org_id", staff.org_id)
      .eq("id", messageId);

    await deliverReply(
      deps.adapter,
      incoming.chatId,
      isNonVisualSource
        ? BOT_MESSAGES.unreadableAudioOrText
        : BOT_MESSAGES.retakePhoto,
      incoming.providerMessageId,
      ackMessageId,
    );
    return { status: "processed", receiptId };
  }

  const vendorId = await findOrCreateVendor(
    deps.supabase,
    staff.org_id,
    ext.vendor_name,
  );

  let costCenterId = staff.active_cost_center_id;
  const codeCandidate =
    ext.cost_center_code ??
    (captionOrText ? extractCostCenterCodeCandidate(captionOrText) : null);

  if (codeCandidate) {
    const cc = await resolveCostCenterByCode(
      deps.supabase,
      staff.org_id,
      codeCandidate,
    );
    if (cc) {
      costCenterId = cc.id;
    }
  }

  if (ext.items.length > 0) {
    const itemRows = ext.items
      .filter((item) => item.qty !== null && item.qty > 0)
      .map((item) => ({
        org_id: staff.org_id,
        receipt_id: receiptId,
        raw_name: item.raw_name,
        normalized_name: normalizeItemName(item.raw_name) || "item",
        qty: item.qty ?? 1,
        unit: normalizeUnit(item.unit),
        unit_price: item.unit_price ?? 0,
        amount: item.amount ?? 0,
      }));

    if (itemRows.length > 0) {
      await deps.supabase.from("receipt_items").insert(itemRows);
    }
  }

  // Simpan hasil ekstraksi ke nota sebelum menjalankan mesin audit deterministik
  await deps.supabase
    .from("receipts")
    .update({
      vendor_id: vendorId,
      cost_center_id: costCenterId,
      receipt_number: ext.receipt_number,
      doc_date: ext.doc_date,
      total_amount: ext.total_amount,
      category: ext.category_hint,
      payment_method: mapPaymentMethod(ext.payment_method),
      extraction: extractionPayload,
      confidence: ext.confidence,
    })
    .eq("org_id", staff.org_id)
    .eq("id", receiptId);

  const auditResult = await runAuditForReceipt(
    deps.supabase,
    staff.org_id,
    receiptId,
    { persistFindings: true },
  );

  let finalStatus: ReceiptStatus;
  const finalFlag = auditResult.flag;
  let replyText: string;

  if (auditResult.suggestedStatus === "needs_clarification") {
    finalStatus = transitionReceiptStatus(currentStatus, "request_clarification");
    const ruleIds = new Set(auditResult.findings.map((f) => f.ruleId));
    if (ruleIds.has("Q-02")) {
      replyText = isNonVisualSource
        ? BOT_MESSAGES.unreadableAudioOrText
        : BOT_MESSAGES.retakePhoto;
    } else if (ruleIds.has("Q-09")) {
      const activeList = await listActiveCostCenters(deps.supabase, staff.org_id);
      replyText = BOT_MESSAGES.missingCostCenter(ext.total_amount, activeList);
    } else if (!ext.doc_date) {
      replyText = BOT_MESSAGES.missingDate;
    } else {
      replyText = isNonVisualSource
        ? BOT_MESSAGES.unreadableAudioOrText
        : BOT_MESSAGES.retakePhoto;
    }
  } else if (auditResult.suggestedStatus === "needs_review") {
    finalStatus = transitionReceiptStatus(currentStatus, "flag_for_review");
    // Alasan kecurigaan (ganda/markup/over-budget/tanpa foto) TIDAK dikirim ke staf (DESIGN.md)
    replyText = BOT_MESSAGES.heldForReview(ext.total_amount);
  } else {
    finalStatus = transitionReceiptStatus(currentStatus, "auto_record");
    const ccLabel = costCenterId
      ? await getCostCenterLabel(deps.supabase, staff.org_id, costCenterId)
      : "Trip/Vila";
    replyText = BOT_MESSAGES.recordedGreen({
      vendorName: ext.vendor_name,
      docDate: ext.doc_date,
      totalAmount: ext.total_amount,
      costCenterLabel: ccLabel,
    });
  }

  await deps.supabase
    .from("receipts")
    .update({
      status: finalStatus,
      flag: finalFlag,
      duplicate_of: auditResult.duplicateOf,
    })
    .eq("org_id", staff.org_id)
    .eq("id", receiptId);

  await insertAuditLog(deps.supabase, {
    orgId: staff.org_id,
    actorId: null,
    actorType: "system",
    action: "extract_complete",
    entityId: receiptId,
    before: { status: currentStatus },
    after: {
      status: finalStatus,
      flag: finalFlag,
      total_amount: ext.total_amount,
    },
    reason: `Ekstraksi ${model} (${promptVersion})`,
  });

  await deps.supabase
    .from("messages")
    .update({ processed_at: new Date().toISOString() })
    .eq("org_id", staff.org_id)
    .eq("id", messageId);

  await deliverReply(
    deps.adapter,
    incoming.chatId,
    replyText,
    incoming.providerMessageId,
    ackMessageId,
  );

  return { status: "processed", receiptId };
}

async function processTextExpense(
  deps: PipelineDeps,
  staff: StaffRecord,
  incoming: IncomingMessage,
  messageId: string,
  expenseText: string,
): Promise<PipelineResult> {
  const ackPromise = sendProcessingAck(
    deps.adapter,
    incoming.chatId,
    BOT_MESSAGES.processingText,
    incoming.providerMessageId,
  );

  const { data: created, error: createError } = await deps.supabase
    .from("receipts")
    .insert({
      org_id: staff.org_id,
      staff_id: staff.id,
      message_id: messageId,
      source: incoming.channel === "telegram" ? "telegram_text" : "whatsapp_text",
      status: "received",
      flag: "yellow",
    })
    .select("id, status")
    .single();

  if (createError) {
    throw new Error(`Gagal membuat item catatan teks: ${createError.message}`);
  }

  const receiptId = created.id as string;
  const currentStatus = transitionReceiptStatus("received", "start_extraction");
  await deps.supabase
    .from("receipts")
    .update({ status: currentStatus })
    .eq("org_id", staff.org_id)
    .eq("id", receiptId);

  const runExtractText = deps.extractTextFn ?? extractTextExpenseWithGemini;
  let extractionResult: ExtractionResult<Extraction>;

  try {
    extractionResult = await runExtractText({
      text: expenseText,
      prompt: buildTextExpensePromptV1(expenseText),
    });
  } catch (err) {
    const ackMessageId = await ackPromise;
    const failedStatus = transitionReceiptStatus(currentStatus, "mark_failed");
    await deps.supabase
      .from("receipts")
      .update({ status: failedStatus, flag: "yellow" })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);

    await insertAuditLog(deps.supabase, {
      orgId: staff.org_id,
      actorId: null,
      actorType: "system",
      action: "extraction_failed",
      entityId: receiptId,
      before: { status: currentStatus },
      after: { status: failedStatus },
      reason:
        err instanceof ExtractionFailedError
          ? `${err.message} (${err.attempts.map((a) => `${a.phase}:${a.model}:${a.error.slice(0, 120)}`).join(" | ")})`
          : "Ekstraksi catatan teks gagal",
    });

    await deliverReply(
      deps.adapter,
      incoming.chatId,
      BOT_MESSAGES.failedProcessing,
      incoming.providerMessageId,
      ackMessageId,
    );
    return { status: "failed", receiptId };
  }

  const ackMessageId = await ackPromise;
  return finalizeExtractedReceipt({
    deps,
    staff,
    incoming,
    messageId,
    receiptId,
    currentStatus,
    extractionResult,
    captionOrText: expenseText,
    rawTextMeta: expenseText,
    isNonVisualSource: true,
    ackMessageId,
  });
}

async function handleTextClarification(
  deps: PipelineDeps,
  staff: StaffRecord,
  incoming: IncomingMessage,
  messageId: string,
): Promise<PipelineResult> {
  const text = (incoming.text ?? "").trim();
  const cmd = parseSlashCommand(text);

  if (!text || cmd === "/start") {
    const activeCostCenters = await listActiveCostCenters(
      deps.supabase,
      staff.org_id,
    );
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.welcome({
        activeCostCenters,
        assignedCostCenterId: staff.active_cost_center_id,
        includePrivacyNotice: true,
      }),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  if (cmd === "/help") {
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.helpMenu(),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  if (cmd === "/tips") {
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.photoTips,
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  if (cmd === "/trip") {
    const activeCostCenters = await listActiveCostCenters(
      deps.supabase,
      staff.org_id,
    );

    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.activeCostCenters(
        activeCostCenters,
        staff.active_cost_center_id,
      ),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  if (cmd === "/status") {
    const { data: recent } = await deps.supabase
      .from("receipts")
      .select("doc_date, total_amount, status")
      .eq("org_id", staff.org_id)
      .eq("staff_id", staff.id)
      .order("created_at", { ascending: false })
      .limit(5);

    const mapped = (
      (recent ?? []) as Array<{
        doc_date: string | null;
        total_amount: number | null;
        status: ReceiptStatus;
      }>
    ).map((r) => ({
      docDate: r.doc_date,
      totalAmount: r.total_amount !== null ? Number(r.total_amount) : null,
      status: r.status,
    }));

    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.recentReceiptStatus(mapped),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  if (cmd === "/summary") {
    const currentMonth =
      extractJakartaPeriodMonth(new Date().toISOString()) ?? "2026-12";
    const [staffReceiptsRes, linkedMember] = await Promise.all([
      deps.supabase
        .from("receipts")
        .select("doc_date, created_at, total_amount, status")
        .eq("org_id", staff.org_id)
        .eq("staff_id", staff.id),
      findLinkedDashboardMember(deps.supabase, staff.org_id, staff.phone),
    ]);

    const allStaffReceipts = (staffReceiptsRes.data ?? []) as Array<{
      doc_date: string | null;
      created_at: string;
      total_amount: number | null;
      status: ReceiptStatus;
    }>;

    const currentMonthReceipts = allStaffReceipts.filter((r) => {
      const m =
        extractPeriodMonth(r.doc_date) ?? extractJakartaPeriodMonth(r.created_at);
      return m === currentMonth;
    });

    const useAllTime =
      currentMonthReceipts.length === 0 && allStaffReceipts.length > 0;
    const scoped = useAllTime ? allStaffReceipts : currentMonthReceipts;
    const monthLabel = useAllTime
      ? "semua periode"
      : formatPeriodMonthLabel(currentMonth);

    let recordedCount = 0;
    let recordedAmount = 0;
    let reviewCount = 0;
    let clarificationCount = 0;

    for (const r of scoped) {
      if (r.status === "auto_recorded" || r.status === "approved") {
        recordedCount += 1;
        recordedAmount += r.total_amount !== null ? Number(r.total_amount) : 0;
      } else if (r.status === "needs_review") {
        reviewCount += 1;
      } else if (
        r.status === "needs_clarification" ||
        r.status === "revision_requested"
      ) {
        clarificationCount += 1;
      }
    }

    let orgReviewQueueCount: number | undefined;
    if (linkedMember) {
      const { data: orgReview } = await deps.supabase
        .from("receipts")
        .select("id")
        .eq("org_id", staff.org_id)
        .eq("status", "needs_review");
      orgReviewQueueCount = (orgReview ?? []).length;
    }

    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.staffSummary({
        monthLabel,
        totalCount: scoped.length,
        recordedCount,
        recordedAmount,
        reviewCount,
        clarificationCount,
        orgReviewQueueCount,
      }),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  if (cmd === "/invoice" || cmd === "/report" || cmd === "/close") {
    const linkedMember = await findLinkedDashboardMember(
      deps.supabase,
      staff.org_id,
      staff.phone,
    );

    if (!linkedMember) {
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.financeDashboardOnly({ command: cmd }),
        incoming.providerMessageId,
      );
      return { status: "first_greeting_only" };
    }

    const currentMonth =
      extractJakartaPeriodMonth(new Date().toISOString()) ?? "2026-12";
    const monthLabel = formatPeriodMonthLabel(currentMonth);

    if (cmd === "/invoice") {
      const { data: invoices } = await deps.supabase
        .from("invoices")
        .select("status, amount")
        .eq("org_id", staff.org_id);

      let draftCount = 0;
      let draftTotal = 0;
      let approvedCount = 0;
      let approvedTotal = 0;
      let sentCount = 0;
      let sentTotal = 0;

      for (const inv of (invoices ?? []) as Array<{
        status: "draft" | "approved" | "sent";
        amount: number;
      }>) {
        const amt = Number(inv.amount);
        if (inv.status === "draft") {
          draftCount += 1;
          draftTotal += amt;
        } else if (inv.status === "approved") {
          approvedCount += 1;
          approvedTotal += amt;
        } else if (inv.status === "sent") {
          sentCount += 1;
          sentTotal += amt;
        }
      }

      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.invoiceSummaryForMember({
          draftCount,
          draftTotal,
          approvedCount,
          approvedTotal,
          sentCount,
          sentTotal,
        }),
        incoming.providerMessageId,
      );
      return { status: "first_greeting_only" };
    }

    if (cmd === "/report") {
      const [receiptsRes, invoicesRes, templatesRes] = await Promise.all([
        deps.supabase
          .from("receipts")
          .select("doc_date, total_amount, status")
          .eq("org_id", staff.org_id),
        deps.supabase
          .from("invoices")
          .select("issued_date, amount, status")
          .eq("org_id", staff.org_id),
        deps.supabase
          .from("report_templates")
          .select("id, approved_by")
          .eq("org_id", staff.org_id),
      ]);

      const recordedExpense = (
        (receiptsRes.data ?? []) as Array<{
          doc_date: string | null;
          total_amount: number | null;
          status: ReceiptStatus;
        }>
      )
        .filter(
          (r) =>
            (r.status === "auto_recorded" || r.status === "approved") &&
            extractPeriodMonth(r.doc_date) === currentMonth,
        )
        .reduce(
          (sum, r) => sum + (r.total_amount !== null ? Number(r.total_amount) : 0),
          0,
        );

      const approvedRevenue = (
        (invoicesRes.data ?? []) as Array<{
          issued_date: string;
          amount: number;
          status: string;
        }>
      )
        .filter(
          (inv) =>
            (inv.status === "approved" || inv.status === "sent") &&
            extractPeriodMonth(inv.issued_date) === currentMonth,
        )
        .reduce((sum, inv) => sum + Number(inv.amount), 0);

      const approvedTemplateCount = (
        (templatesRes.data ?? []) as Array<{ approved_by: string | null }>
      ).filter((t) => Boolean(t.approved_by)).length;

      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.reportSummaryForMember({
          monthLabel,
          recordedExpense,
          approvedRevenue,
          approvedTemplateCount,
        }),
        incoming.providerMessageId,
      );
      return { status: "first_greeting_only" };
    }

    // cmd === "/close"
    const [periodsRes, receiptsRes, invoicesRes] = await Promise.all([
      deps.supabase
        .from("periods")
        .select("month, status")
        .eq("org_id", staff.org_id)
        .order("month", { ascending: false }),
      deps.supabase
        .from("receipts")
        .select("doc_date, created_at, status")
        .eq("org_id", staff.org_id),
      deps.supabase
        .from("invoices")
        .select("issued_date, status")
        .eq("org_id", staff.org_id),
    ]);

    const periods = (periodsRes.data ?? []) as Array<{
      month: string;
      status: "open" | "closed";
    }>;
    const currentPeriodRow = periods.find((p) => p.month === currentMonth);
    const latestClosed = periods.find((p) => p.status === "closed");

    const hangingStatuses = new Set<ReceiptStatus>([
      "needs_review",
      "needs_clarification",
      "revision_requested",
      "failed",
      "received",
      "extracting",
    ]);

    const hangingReceiptCount = (
      (receiptsRes.data ?? []) as Array<{
        doc_date: string | null;
        created_at: string;
        status: ReceiptStatus;
      }>
    ).filter((r) => {
      const m =
        extractPeriodMonth(r.doc_date) ?? extractJakartaPeriodMonth(r.created_at);
      return m === currentMonth && hangingStatuses.has(r.status);
    }).length;

    const draftInvoiceCount = (
      (invoicesRes.data ?? []) as Array<{
        issued_date: string;
        status: string;
      }>
    ).filter(
      (inv) =>
        inv.status === "draft" &&
        extractPeriodMonth(inv.issued_date) === currentMonth,
    ).length;

    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.closingStatusForMember({
        monthLabel,
        periodStatus: currentPeriodRow?.status ?? "open",
        hangingReceiptCount,
        draftInvoiceCount,
        latestClosedMonthLabel: latestClosed
          ? formatPeriodMonthLabel(latestClosed.month)
          : null,
      }),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  const parsedExpenseCmd = parseTextExpenseCommand(text);
  if (parsedExpenseCmd.isExplicitCommand) {
    if (!parsedExpenseCmd.payload) {
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.voiceGuide,
        incoming.providerMessageId,
      );
      return { status: "first_greeting_only" };
    }
    return processTextExpense(
      deps,
      staff,
      incoming,
      messageId,
      parsedExpenseCmd.payload,
    );
  }

  if (cmd) {
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.unknownCommand(cmd),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  const pending = await findPendingReceiptForStaff(
    deps.supabase,
    staff.org_id,
    staff.id,
  );
  if (!pending) {
    if (looksLikeTextExpense(text)) {
      return processTextExpense(deps, staff, incoming, messageId, text);
    }
    if (CASUAL_GREETING_PATTERN.test(text)) {
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.casualGreeting(),
        incoming.providerMessageId,
      );
      return { status: "first_greeting_only" };
    }
    if (CASUAL_THANKS_PATTERN.test(text)) {
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.casualThanks(),
        incoming.providerMessageId,
      );
      return { status: "first_greeting_only" };
    }
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.fallbackUnknown(),
      incoming.providerMessageId,
    );
    return { status: "first_greeting_only" };
  }

  let nextDocDate = pending.doc_date;
  let nextCostCenterId = pending.cost_center_id;
  let updated = false;

  if (!nextDocDate) {
    const parsedDate = parseClarificationDate(text);
    if (parsedDate) {
      nextDocDate = parsedDate;
      updated = true;
    }
  }

  if (!nextCostCenterId) {
    const codeCandidate = extractCostCenterCodeCandidate(text);
    if (codeCandidate) {
      const cc = await resolveCostCenterByCode(
        deps.supabase,
        staff.org_id,
        codeCandidate,
      );
      if (cc) {
        nextCostCenterId = cc.id;
        updated = true;
      } else {
        const activeList = await listActiveCostCenters(
          deps.supabase,
          staff.org_id,
        );
        await deps.adapter.sendText(
          incoming.chatId,
          BOT_MESSAGES.costCenterNotFound(codeCandidate, activeList),
          incoming.providerMessageId,
        );
        return { status: "clarified", receiptId: pending.id };
      }
    }
  }

  if (!updated) {
    if (pending.total_amount === null) {
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.retakePhoto,
        incoming.providerMessageId,
      );
    } else if (!nextCostCenterId) {
      const activeList = await listActiveCostCenters(deps.supabase, staff.org_id);
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.missingCostCenter(pending.total_amount, activeList),
        incoming.providerMessageId,
      );
    } else {
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.missingDate,
        incoming.providerMessageId,
      );
    }
    return { status: "clarified", receiptId: pending.id };
  }

  // Simpan perubahan klarifikasi terlebih dahulu agar mesin audit membaca nilai terbaru
  const { error: preUpdateError } = await deps.supabase
    .from("receipts")
    .update({
      doc_date: nextDocDate,
      cost_center_id: nextCostCenterId,
    })
    .eq("org_id", staff.org_id)
    .eq("id", pending.id);

  if (preUpdateError) {
    throw new Error(
      `Gagal memperbarui klarifikasi nota: ${preUpdateError.message}`,
    );
  }

  const auditResult = await runAuditForReceipt(
    deps.supabase,
    staff.org_id,
    pending.id,
    { persistFindings: true },
  );

  let nextStatus: ReceiptStatus = pending.status;
  const nextFlag = auditResult.flag;

  if (auditResult.suggestedStatus === "auto_recorded") {
    nextStatus = transitionReceiptStatus(pending.status, "auto_record");
  } else if (auditResult.suggestedStatus === "needs_review") {
    nextStatus = transitionReceiptStatus(pending.status, "flag_for_review");
  }

  const { error: updateError } = await deps.supabase
    .from("receipts")
    .update({
      status: nextStatus,
      flag: nextFlag,
      duplicate_of: auditResult.duplicateOf,
    })
    .eq("org_id", staff.org_id)
    .eq("id", pending.id);

  if (updateError) {
    throw new Error(`Gagal memperbarui status klarifikasi nota: ${updateError.message}`);
  }

  await insertAuditLog(deps.supabase, {
    orgId: staff.org_id,
    actorId: staff.id,
    actorType: "staff",
    action: "clarify",
    entityId: pending.id,
    before: {
      doc_date: pending.doc_date,
      cost_center_id: pending.cost_center_id,
      status: pending.status,
    },
    after: {
      doc_date: nextDocDate,
      cost_center_id: nextCostCenterId,
      status: nextStatus,
    },
    reason: "Klarifikasi staf melalui chat",
  });

  if (nextStatus === "auto_recorded" && nextCostCenterId && pending.total_amount !== null) {
    const ccLabel = await getCostCenterLabel(
      deps.supabase,
      staff.org_id,
      nextCostCenterId,
    );
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.recordedGreen({
        vendorName: pending.extraction?.vendor_name ?? null,
        docDate: nextDocDate,
        totalAmount: pending.total_amount,
        costCenterLabel: ccLabel,
      }),
      incoming.providerMessageId,
    );
  } else if (nextStatus === "needs_review") {
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.heldForReview(pending.total_amount),
      incoming.providerMessageId,
    );
  } else if (!nextCostCenterId) {
    const activeList = await listActiveCostCenters(deps.supabase, staff.org_id);
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.missingCostCenter(pending.total_amount, activeList),
      incoming.providerMessageId,
    );
  } else if (!nextDocDate) {
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.missingDate,
      incoming.providerMessageId,
    );
  }

  return { status: "clarified", receiptId: pending.id };
}

export async function processIncomingMessage(
  deps: PipelineDeps,
  incoming: IncomingMessage,
): Promise<PipelineResult> {
  const staff = await findActiveStaff(deps.supabase, incoming);
  if (!staff) {
    console.warn(
      `[webhook] Pengirim tidak terdaftar: ${maskSenderId(incoming.senderId)}`,
    );
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.unregisteredSender,
      incoming.providerMessageId,
    );
    return { status: "unregistered_sender" };
  }

  // Simpan pesan secara idempoten (T-02: webhook ganda tidak menggandakan)
  const { data: msgRow, error: msgError } = await deps.supabase
    .from("messages")
    .insert({
      org_id: staff.org_id,
      provider_message_id: incoming.providerMessageId,
      staff_id: staff.id,
      chat_id: incoming.chatId,
      type: incoming.type,
      raw_caption: incoming.caption ?? incoming.text ?? null,
    })
    .select("id")
    .single();

  if (msgError) {
    if (msgError.code === "23505") {
      return { status: "duplicate_ignored" };
    }
    throw new Error(`Gagal mencatat pesan masuk: ${msgError.message}`);
  }

  const messageId = msgRow.id as string;

  // Pemberitahuan pemrosesan data pada pesan pertama (UU PDP)
  if (!staff.consent_at) {
    await deps.supabase
      .from("staff")
      .update({ consent_at: new Date().toISOString() })
      .eq("org_id", staff.org_id)
      .eq("id", staff.id);

    const firstCmd =
      incoming.type === "text" ? parseSlashCommand(incoming.text ?? "") : null;

    if (
      incoming.type === "text" &&
      !looksLikeTextExpense(incoming.text ?? "") &&
      (!firstCmd || firstCmd === "/start")
    ) {
      const activeCostCenters = await listActiveCostCenters(
        deps.supabase,
        staff.org_id,
      );
      await deps.adapter.sendText(
        incoming.chatId,
        BOT_MESSAGES.welcome({
          activeCostCenters,
          assignedCostCenterId: staff.active_cost_center_id,
          includePrivacyNotice: true,
        }),
        incoming.providerMessageId,
      );
      await deps.supabase
        .from("messages")
        .update({ processed_at: new Date().toISOString() })
        .eq("org_id", staff.org_id)
        .eq("id", messageId);
      return { status: "first_greeting_only" };
    }
  }

  if (incoming.type === "text") {
    const res = await handleTextClarification(deps, staff, incoming, messageId);
    await deps.supabase
      .from("messages")
      .update({ processed_at: new Date().toISOString() })
      .eq("org_id", staff.org_id)
      .eq("id", messageId);
    return res;
  }

  if (
    (incoming.type !== "image" &&
      incoming.type !== "document" &&
      incoming.type !== "audio") ||
    !incoming.mediaId
  ) {
    await deps.adapter.sendText(
      incoming.chatId,
      BOT_MESSAGES.unsupportedFile,
      incoming.providerMessageId,
    );
    return { status: "processed" };
  }

  const isAudio = incoming.type === "audio";
  // Kirim balasan instan (<1 detik) paralel dengan unduh media; nanti disunting in-place dengan hasil akhir
  const [ackMessageId, media] = await Promise.all([
    sendProcessingAck(
      deps.adapter,
      incoming.chatId,
      isAudio ? BOT_MESSAGES.processingVoice : BOT_MESSAGES.processingReceipt,
      incoming.providerMessageId,
    ),
    deps.adapter.downloadMedia(incoming.mediaId),
  ]);
  const normalizedMime = normalizeMediaMimeType(
    media.mimeType && media.mimeType !== "application/octet-stream"
      ? media.mimeType
      : (incoming.mimeType ?? media.mimeType),
  );
  const validation = isAudio
    ? validateVoiceNoteFile(normalizedMime, media.sizeBytes)
    : validateMediaFile(normalizedMime, media.sizeBytes, {
        allowPdf: true,
      });
  if (!validation.ok) {
    await deliverReply(
      deps.adapter,
      incoming.chatId,
      BOT_MESSAGES.unsupportedFile,
      incoming.providerMessageId,
      ackMessageId,
    );
    return { status: "processed" };
  }

  // Cek apakah ini foto ulang untuk nota tertunda milik staf (F3)
  const pending = isAudio
    ? null
    : await findPendingReceiptForStaff(deps.supabase, staff.org_id, staff.id);

  let receiptId: string;
  let currentStatus: ReceiptStatus;

  if (
    pending &&
    (pending.status === "revision_requested" ||
      (pending.status === "needs_clarification" && pending.total_amount === null))
  ) {
    receiptId = pending.id;
    currentStatus = transitionReceiptStatus(pending.status, "retry_extraction");
    await deps.supabase
      .from("receipts")
      .update({ status: currentStatus, message_id: messageId })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);
  } else {
    const receiptSource = isAudio
      ? incoming.channel === "telegram"
        ? "telegram_audio"
        : "whatsapp_audio"
      : incoming.channel === "telegram"
        ? "telegram_image"
        : "whatsapp_image";

    const { data: created, error: createError } = await deps.supabase
      .from("receipts")
      .insert({
        org_id: staff.org_id,
        staff_id: staff.id,
        message_id: messageId,
        source: receiptSource,
        status: "received",
        flag: isAudio ? "yellow" : "green",
      })
      .select("id, status")
      .single();

    if (createError) {
      throw new Error(`Gagal membuat item nota: ${createError.message}`);
    }

    receiptId = created.id as string;
    currentStatus = transitionReceiptStatus("received", "start_extraction");
    await deps.supabase
      .from("receipts")
      .update({ status: currentStatus })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);
  }

  const isPdf = !isAudio && normalizedMime === "application/pdf";
  const fileSha256 = computeSha256(media.buffer);
  const extractionBuffer =
    isPdf || isAudio
      ? media.buffer
      : await compressReceiptImage(media.buffer);
  const extractionMimeType: "image/jpeg" | "application/pdf" | "audio/ogg" =
    isAudio ? "audio/ogg" : isPdf ? "application/pdf" : "image/jpeg";

  const runExtract = deps.extractFn ?? extractReceiptWithGemini;

  // Jalankan phash + unggah storage + ekstraksi AI secara paralel agar hemat waktu 1-2 detik
  const storageAndHashPromise = Promise.all([
    isPdf || isAudio ? Promise.resolve(null) : computeImagePhash(extractionBuffer),
    uploadReceiptFile(
      deps.supabase,
      staff.org_id,
      receiptId,
      extractionBuffer,
      extractionMimeType,
    ),
  ]).then(async ([imagePhash, filePath]) => {
    await deps.supabase
      .from("receipts")
      .update({
        file_path: filePath,
        file_sha256: fileSha256,
        image_phash: imagePhash,
      })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);
  });

  let extractionResult: ExtractionResult<Extraction>;

  try {
    const [, extracted] = await Promise.all([
      storageAndHashPromise,
      runExtract({
        buffer: extractionBuffer,
        mimeType: extractionMimeType,
        caption: incoming.caption,
        prompt: buildExtractionPromptV1(incoming.caption),
      }),
    ]);
    extractionResult = extracted;
  } catch (err) {
    // Pastikan unggah file tetap selesai tersimpan agar tim keuangan tetap bisa melihat foto nota
    await storageAndHashPromise.catch(() => undefined);

    const failedStatus = transitionReceiptStatus(currentStatus, "mark_failed");
    await deps.supabase
      .from("receipts")
      .update({ status: failedStatus, flag: "yellow" })
      .eq("org_id", staff.org_id)
      .eq("id", receiptId);

    await insertAuditLog(deps.supabase, {
      orgId: staff.org_id,
      actorId: null,
      actorType: "system",
      action: "extraction_failed",
      entityId: receiptId,
      before: { status: currentStatus },
      after: { status: failedStatus },
      reason:
        err instanceof ExtractionFailedError
          ? `${err.message} (${err.attempts.map((a) => `${a.phase}:${a.model}:${a.error.slice(0, 120)}`).join(" | ")})`
          : "Ekstraksi AI gagal",
    });

    await deliverReply(
      deps.adapter,
      incoming.chatId,
      BOT_MESSAGES.failedProcessing,
      incoming.providerMessageId,
      ackMessageId,
    );
    return { status: "failed", receiptId };
  }

  return finalizeExtractedReceipt({
    deps,
    staff,
    incoming,
    messageId,
    receiptId,
    currentStatus,
    extractionResult,
    captionOrText: incoming.caption,
    isNonVisualSource: isAudio,
    ackMessageId,
  });
}

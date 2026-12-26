import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROMPT_VERSION, type Extraction } from "@/ai/schemas";
import { BOT_MESSAGES } from "@/channels/messages";
import type { ChannelAdapter, IncomingMessage } from "@/channels/types";
import {
  decideReceipt,
  updateReceiptFields,
  upsertBudget,
} from "@/db/audit-service";
import {
  confirmReconciliationMatch,
  createInvoice,
  markReceiptAsCash,
  transitionInvoiceStatus,
} from "@/db/m4-service";
import {
  closePeriod,
  createCostCenter,
  generateApprovedInvoicePdf,
  updateAuditThresholds,
  upsertReferencePrice,
  upsertStaffMember,
} from "@/db/m6-service";
import {
  processIncomingMessage,
  type PipelineDeps,
} from "@/db/receipt-pipeline";

type Row = Record<string, unknown>;

type TableName =
  | "organizations"
  | "staff"
  | "messages"
  | "receipts"
  | "cost_centers"
  | "budgets"
  | "reference_prices"
  | "vendors"
  | "receipt_items"
  | "audit_findings"
  | "audit_logs"
  | "invoices"
  | "bank_transactions"
  | "matches"
  | "periods";

class InMemoryM6Db {
  private seq = 1;
  readonly uploadedFiles: Array<{
    bucket: string;
    path: string;
    buffer: Buffer;
    contentType?: string;
  }> = [];

  readonly tables: Record<TableName, Row[]> = {
    organizations: [],
    staff: [],
    messages: [],
    receipts: [],
    cost_centers: [],
    budgets: [],
    reference_prices: [],
    vendors: [],
    receipt_items: [],
    audit_findings: [],
    audit_logs: [],
    invoices: [],
    bank_transactions: [],
    matches: [],
    periods: [],
  };

  nextUuid(): string {
    const n = String(this.seq++).padStart(12, "0");
    return `00000000-0000-4000-8000-${n}`;
  }

  from(table: TableName): MockM6Builder {
    return new MockM6Builder(this, table);
  }

  readonly storage = {
    from: (bucket: string) => ({
      upload: async (
        path: string,
        buffer: Buffer,
        options?: { contentType?: string },
      ) => {
        this.uploadedFiles.push({
          bucket,
          path,
          buffer,
          contentType: options?.contentType,
        });
        return { data: { path }, error: null };
      },
      createSignedUrl: async (path: string) => ({
        data: { signedUrl: `https://example.supabase.co/signed/${path}` },
        error: null,
      }),
    }),
  };

  asClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

class MockM6Builder
  implements
    PromiseLike<{
      data: unknown;
      error: { code?: string; message: string } | null;
    }>
{
  private op: "select" | "insert" | "update" | "delete" = "select";
  private selectCols: string | null = null;
  private payload: Row | Row[] | null = null;
  private filters: Array<(row: Row) => boolean> = [];
  private orderBy: { col: string; ascending: boolean } | null = null;
  private limitN: number | null = null;
  private returning = false;

  constructor(
    private readonly db: InMemoryM6Db,
    private readonly table: TableName,
  ) {}

  select(columns?: string): this {
    this.selectCols = columns ?? null;
    if (this.op === "insert" || this.op === "update") {
      this.returning = true;
    } else {
      this.op = "select";
    }
    return this;
  }

  insert(values: Row | Row[]): this {
    this.op = "insert";
    this.payload = values;
    return this;
  }

  update(values: Row): this {
    this.op = "update";
    this.payload = values;
    return this;
  }

  delete(): this {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown): this {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  in(col: string, vals: unknown[]): this {
    this.filters.push((r) => vals.includes(r[col]));
    return this;
  }

  lt(col: string, val: string): this {
    this.filters.push(
      (r) => typeof r[col] === "string" && (r[col] as string) < val,
    );
    return this;
  }

  ilike(col: string, pattern: string): this {
    const regex = new RegExp(
      `^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      "i",
    );
    this.filters.push(
      (r) => typeof r[col] === "string" && regex.test(r[col] as string),
    );
    return this;
  }

  or(expr: string): this {
    const clauses = expr
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    this.filters.push((row) =>
      clauses.some((clause) => {
        const m = /^([^.]+)\.eq\.(.*)$/.exec(clause);
        if (!m || !m[1]) return false;
        const actual = row[m[1]];
        return (
          actual !== null &&
          actual !== undefined &&
          String(actual) === (m[2] ?? "")
        );
      }),
    );
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }): this {
    this.orderBy = { col, ascending: opts?.ascending ?? true };
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  async single() {
    const res = this.exec();
    if (res.error) return { data: null, error: res.error };
    const rows = res.data as Row[];
    if (!rows[0]) {
      return { data: null, error: { code: "PGRST116", message: "Not found" } };
    }
    return { data: rows[0], error: null };
  }

  async maybeSingle() {
    const res = this.exec();
    if (res.error) return { data: null, error: res.error };
    const rows = res.data as Row[];
    return { data: rows[0] ?? null, error: null };
  }

  then<T1 = unknown, T2 = never>(
    onfulfilled?:
      | ((value: {
          data: unknown;
          error: { code?: string; message: string } | null;
        }) => T1 | PromiseLike<T1>)
      | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): Promise<T1 | T2> {
    return Promise.resolve(this.exec()).then(onfulfilled, onrejected);
  }

  private matches(row: Row): boolean {
    return this.filters.every((fn) => fn(row));
  }

  private hydrateRow(row: Row): Row {
    const copy: Row = { ...row };
    if (
      this.table === "invoices" &&
      this.selectCols?.includes("cost_centers(")
    ) {
      const cc = this.db.tables.cost_centers.find(
        (c) => c.id === row.cost_center_id && c.org_id === row.org_id,
      );
      copy.cost_centers = cc ? { code: cc.code, name: cc.name } : null;
    }
    return copy;
  }

  private checkUniqueConflict(rows: Row[], item: Row): string | null {
    if (
      this.table === "messages" &&
      rows.some(
        (r) =>
          r.org_id === item.org_id &&
          r.provider_message_id === item.provider_message_id,
      )
    ) {
      return "duplicate message";
    }
    if (
      this.table === "vendors" &&
      rows.some(
        (r) =>
          r.org_id === item.org_id &&
          r.normalized_name === item.normalized_name,
      )
    ) {
      return "duplicate vendor";
    }
    if (
      this.table === "cost_centers" &&
      rows.some((r) => r.org_id === item.org_id && r.code === item.code)
    ) {
      return "duplicate cost_center code";
    }
    if (
      this.table === "budgets" &&
      rows.some(
        (r) =>
          r.org_id === item.org_id &&
          r.cost_center_id === item.cost_center_id &&
          r.category === item.category &&
          (r.month ?? null) === (item.month ?? null),
      )
    ) {
      return "duplicate budget";
    }
    if (
      this.table === "periods" &&
      rows.some((r) => r.org_id === item.org_id && r.month === item.month)
    ) {
      return "duplicate period";
    }
    return null;
  }

  private exec(): {
    data: Row[];
    error: { code?: string; message: string } | null;
  } {
    const rows = this.db.tables[this.table];

    if (this.op === "insert") {
      const items = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const inserted: Row[] = [];
      for (const item of items) {
        const conflictMsg = this.checkUniqueConflict(rows, item);
        if (conflictMsg) {
          return {
            data: [],
            error: { code: "23505", message: conflictMsg },
          };
        }
        const nowIso = new Date().toISOString();
        const row: Row = {
          id: typeof item.id === "string" ? item.id : this.db.nextUuid(),
          created_at:
            typeof item.created_at === "string" ? item.created_at : nowIso,
          updated_at:
            typeof item.updated_at === "string" ? item.updated_at : nowIso,
          ...item,
        };
        rows.push(row);
        inserted.push(this.hydrateRow(row));
      }
      return { data: this.returning ? inserted : [], error: null };
    }

    if (this.op === "update") {
      if (this.table === "audit_logs") {
        return {
          data: [],
          error: {
            message:
              "audit_logs bersifat immutable dan tidak boleh diubah atau dihapus",
          },
        };
      }
      const patch =
        !Array.isArray(this.payload) && this.payload ? this.payload : {};
      const updated: Row[] = [];
      for (const row of rows) {
        if (this.matches(row)) {
          Object.assign(row, patch, { updated_at: new Date().toISOString() });
          updated.push(this.hydrateRow(row));
        }
      }
      return { data: this.returning ? updated : [], error: null };
    }

    if (this.op === "delete") {
      if (this.table === "audit_logs") {
        return {
          data: [],
          error: {
            message:
              "audit_logs bersifat immutable dan tidak boleh diubah atau dihapus",
          },
        };
      }
      const kept = rows.filter((r) => !this.matches(r));
      rows.length = 0;
      rows.push(...kept);
      return { data: [], error: null };
    }

    let matched = rows
      .filter((r) => this.matches(r))
      .map((r) => this.hydrateRow(r));
    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      matched.sort((a, b) => {
        const cmp = String(a[col] ?? "").localeCompare(String(b[col] ?? ""));
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitN !== null) {
      matched = matched.slice(0, this.limitN);
    }
    return { data: matched, error: null };
  }
}

function getTodayJakartaIso(): string {
  const jakarta = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return jakarta.toISOString().slice(0, 10);
}

function makeNonVisualExtraction(overrides?: Partial<Extraction>): Extraction {
  return {
    doc_type: "voice_expense",
    vendor_name: "SPBU Pertamina Kuta",
    receipt_number: null,
    doc_date: getTodayJakartaIso(),
    items: [
      {
        raw_name: "Pertalite",
        qty: 15,
        unit: "liter",
        unit_price: 10000,
        amount: 150000,
      },
    ],
    subtotal: 150000,
    discount: 0,
    tax_and_fee: 0,
    total_amount: 150000,
    payment_method: "cash",
    category_hint: "transport",
    cost_center_code: "BALI-012",
    quality: {
      is_readable: true,
      is_handwritten: false,
      is_cropped: false,
      has_visible_edits: false,
    },
    unreadable_fields: [],
    confidence: 0.94,
    ...overrides,
  };
}

describe("M6 Integration: Voice/Text Expense (F13), PDF Invoice (F14), Period Lock (F15), Owner Settings RBAC", () => {
  const orgId = "00000000-0000-4000-8000-000000000010";
  const otherOrgId = "00000000-0000-4000-8000-000000000099";
  const ownerUserId = "00000000-0000-4000-8000-000000000021";
  const financeUserId = "00000000-0000-4000-8000-000000000022";
  const staffId = "00000000-0000-4000-8000-000000000031";
  const ccId = "00000000-0000-4000-8000-000000000041";

  let db: InMemoryM6Db;
  let replies: string[];
  let adapter: ChannelAdapter;

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-pub");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "receipts");

    db = new InMemoryM6Db();
    replies = [];

    db.tables.organizations.push({
      id: orgId,
      name: "PT Nusantara Tour & Villa",
      settings: {},
    });
    db.tables.staff.push({
      id: staffId,
      org_id: orgId,
      name: "Budi Driver",
      phone: "tg:9001",
      telegram_user_id: "9001",
      active_cost_center_id: ccId,
      is_active: true,
      consent_at: "2026-12-01T00:00:00.000Z",
    });
    db.tables.cost_centers.push({
      id: ccId,
      org_id: orgId,
      type: "trip",
      code: "BALI-012",
      name: "Trip Bali Desember",
      start_date: null,
      end_date: null,
      is_active: true,
    });
    db.tables.budgets.push(
      {
        id: db.nextUuid(),
        org_id: orgId,
        cost_center_id: ccId,
        category: "transport",
        month: null,
        amount: 5_000_000,
      },
      {
        id: db.nextUuid(),
        org_id: orgId,
        cost_center_id: ccId,
        category: "konsumsi",
        month: null,
        amount: 5_000_000,
      },
    );
    db.tables.reference_prices.push({
      id: db.nextUuid(),
      org_id: orgId,
      normalized_name: "air galon",
      unit: "galon",
      price: 20_000,
      valid_from: "2026-01-01",
    });

    adapter = {
      channel: "telegram",
      verifyWebhook: async () => true,
      parseIncoming: () => null,
      downloadMedia: async () => {
        const buf = Buffer.from("OggS-mock-opus-voice-note-data");
        return {
          buffer: buf,
          mimeType: "audio/ogg",
          sizeBytes: buf.length,
        };
      },
      sendText: async (_chatId, text) => {
        replies.push(text);
      },
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // ============================================================================
  // F13: VOICE NOTE (audio/ogg)
  // ============================================================================

  it("F13 Voice Note: audio/ogg diunggah ke storage, source=telegram_audio, memicu Q-08, status=needs_review, dan tidak membocorkan alasan kecurigaan", async () => {
    const ext = makeNonVisualExtraction();
    const deps: PipelineDeps = {
      supabase: db.asClient(),
      adapter,
      extractFn: async () => ({
        data: ext,
        model: "gemini-3.8-flash",
        promptVersion: PROMPT_VERSION,
      }),
    };

    const msg: IncomingMessage = {
      channel: "telegram",
      providerMessageId: "tg:9001:m6-voice-1",
      senderId: "9001",
      chatId: "9001",
      type: "audio",
      mediaId: "voice-file-1",
      mimeType: "audio/ogg",
      receivedAt: new Date().toISOString(),
    };

    const res = await processIncomingMessage(deps, msg);
    expect(res.status).toBe("processed");
    expect(res.receiptId).toBeTruthy();

    expect(db.uploadedFiles.length).toBe(1);
    expect(db.uploadedFiles[0]?.path.endsWith(".ogg")).toBe(true);
    expect(db.uploadedFiles[0]?.contentType).toBe("audio/ogg");

    const receipt = db.tables.receipts.find((r) => r.id === res.receiptId)!;
    expect(receipt.source).toBe("telegram_audio");
    expect(receipt.flag).toBe("yellow");
    expect(receipt.status).toBe("needs_review");

    const findings = db.tables.audit_findings.filter(
      (f) => f.receipt_id === res.receiptId,
    );
    expect(findings.some((f) => f.rule_id === "Q-08")).toBe(true);

    expect(replies[0]).toBe(BOT_MESSAGES.heldForReview(150000));
    expect(replies[0]).not.toMatch(/suara|tanpa foto|Q-08/i);
  });

  it("F13 Voice Note dengan markup (M-01): flag=red mengalahkan yellow, status=needs_review", async () => {
    const markupExt = makeNonVisualExtraction({
      vendor_name: "Warung Sumber Air",
      category_hint: "konsumsi",
      items: [
        {
          raw_name: "Air Galon",
          qty: 2,
          unit: "galon",
          unit_price: 35000,
          amount: 70000,
        },
      ],
      subtotal: 70000,
      total_amount: 70000,
    });

    const deps: PipelineDeps = {
      supabase: db.asClient(),
      adapter,
      extractFn: async () => ({
        data: markupExt,
        model: "gemini-3.8-flash",
        promptVersion: PROMPT_VERSION,
      }),
    };

    const msg: IncomingMessage = {
      channel: "telegram",
      providerMessageId: "tg:9001:m6-voice-markup",
      senderId: "9001",
      chatId: "9001",
      type: "audio",
      mediaId: "voice-file-markup",
      mimeType: "audio/ogg",
      receivedAt: new Date().toISOString(),
    };

    const res = await processIncomingMessage(deps, msg);
    expect(res.status).toBe("processed");

    const receipt = db.tables.receipts.find((r) => r.id === res.receiptId)!;
    expect(receipt.source).toBe("telegram_audio");
    expect(receipt.flag).toBe("red");
    expect(receipt.status).toBe("needs_review");

    const ruleIds = db.tables.audit_findings
      .filter((f) => f.receipt_id === res.receiptId)
      .map((f) => f.rule_id);
    expect(ruleIds).toContain("Q-08");
    expect(ruleIds).toContain("M-01");
    expect(replies[0]).toBe(BOT_MESSAGES.heldForReview(70000));
  });

  // ============================================================================
  // F13: TEXT EXPENSE
  // ============================================================================

  it("F13 Text Expense: teks bebas dan /voice <catatan> disimpan dengan source=telegram_text, _meta.raw_text, Q-08, flag=yellow, status=needs_review, dan /voice kosong membalas panduan", async () => {
    const deps: PipelineDeps = {
      supabase: db.asClient(),
      adapter,
      extractTextFn: async ({ text }) => {
        if (text.includes("parkir")) {
          return {
            data: makeNonVisualExtraction({
              vendor_name: "Parkir Pantai Kuta",
              items: [
                {
                  raw_name: "Parkir Mobil",
                  qty: 1,
                  unit: "pcs",
                  unit_price: 25000,
                  amount: 25000,
                },
              ],
              subtotal: 25000,
              total_amount: 25000,
            }),
            model: "gemini-3.8-flash",
            promptVersion: PROMPT_VERSION,
          };
        }
        return {
          data: makeNonVisualExtraction(),
          model: "gemini-3.8-flash",
          promptVersion: PROMPT_VERSION,
        };
      },
    };

    // 1. Teks bebas pengeluaran
    const freeText = "Beli bensin 150rb di SPBU Kuta BALI-012";
    const freeRes = await processIncomingMessage(deps, {
      channel: "telegram",
      providerMessageId: "tg:9001:m6-text-1",
      senderId: "9001",
      chatId: "9001",
      type: "text",
      text: freeText,
      receivedAt: new Date().toISOString(),
    });
    expect(freeRes.status).toBe("processed");
    expect(freeRes.receiptId).toBeTruthy();

    const freeReceipt = db.tables.receipts.find(
      (r) => r.id === freeRes.receiptId,
    )!;
    expect(freeReceipt.source).toBe("telegram_text");
    expect(freeReceipt.flag).toBe("yellow");
    expect(freeReceipt.status).toBe("needs_review");
    expect(
      (freeReceipt.extraction as { _meta?: { raw_text?: string } })?._meta
        ?.raw_text,
    ).toBe(freeText);
    expect(
      db.tables.audit_findings.some(
        (f) => f.receipt_id === freeRes.receiptId && f.rule_id === "Q-08",
      ),
    ).toBe(true);
    expect(replies[0]).toBe(BOT_MESSAGES.heldForReview(150000));

    // 2. Perintah eksplisit /voice <catatan>
    const cmdRes = await processIncomingMessage(deps, {
      channel: "telegram",
      providerMessageId: "tg:9001:m6-text-2",
      senderId: "9001",
      chatId: "9001",
      type: "text",
      text: "/voice Beli parkir 25rb BALI-012",
      receivedAt: new Date().toISOString(),
    });
    expect(cmdRes.status).toBe("processed");
    expect(cmdRes.receiptId).toBeTruthy();

    const cmdReceipt = db.tables.receipts.find(
      (r) => r.id === cmdRes.receiptId,
    )!;
    expect(cmdReceipt.source).toBe("telegram_text");
    expect(cmdReceipt.flag).toBe("yellow");
    expect(cmdReceipt.status).toBe("needs_review");
    expect(
      (cmdReceipt.extraction as { _meta?: { raw_text?: string } })?._meta
        ?.raw_text,
    ).toBe("Beli parkir 25rb BALI-012");
    expect(
      db.tables.audit_findings.some(
        (f) => f.receipt_id === cmdRes.receiptId && f.rule_id === "Q-08",
      ),
    ).toBe(true);
    expect(replies[1]).toBe(BOT_MESSAGES.heldForReview(25000));

    // 3. /voice kosong hanya mengirim panduan tanpa membuat nota
    const receiptCountBefore = db.tables.receipts.length;
    const bareRes = await processIncomingMessage(deps, {
      channel: "telegram",
      providerMessageId: "tg:9001:m6-text-3",
      senderId: "9001",
      chatId: "9001",
      type: "text",
      text: "/voice",
      receivedAt: new Date().toISOString(),
    });
    expect(bareRes.status).toBe("first_greeting_only");
    expect(bareRes.receiptId).toBeUndefined();
    expect(db.tables.receipts.length).toBe(receiptCountBefore);
    expect(replies[2]).toBe(BOT_MESSAGES.voiceGuide);
  });

  // ============================================================================
  // F14: PDF INVOICE
  // ============================================================================

  it("F14 PDF Invoice: menolak draft (403), menolak lintas org (404), dan menghasilkan buffer %PDF-1.4 valid + audit_logs untuk approved/sent", async () => {
    const draftId = db.nextUuid();
    const approvedId = db.nextUuid();
    const sentId = db.nextUuid();

    db.tables.invoices.push(
      {
        id: draftId,
        org_id: orgId,
        cost_center_id: ccId,
        type: "dp",
        client_name: "Keluarga Draft",
        amount: 2_500_000,
        issued_date: "2026-12-10",
        status: "draft",
        notes: null,
      },
      {
        id: approvedId,
        org_id: orgId,
        cost_center_id: ccId,
        type: "dp",
        client_name: "Keluarga Andi",
        amount: 5_000_000,
        issued_date: "2026-12-12",
        status: "approved",
        notes: "DP paket Bali",
      },
      {
        id: sentId,
        org_id: orgId,
        cost_center_id: ccId,
        type: "settlement",
        client_name: "PT Maju Wisata",
        amount: 7_500_000,
        issued_date: "2026-12-14",
        status: "sent",
        notes: "Pelunasan grup",
      },
    );

    const supabase = db.asClient();

    // Draft ditolak 403
    const draftRes = await generateApprovedInvoicePdf(supabase, {
      orgId,
      companyName: "PT Nusantara Tour & Villa",
      actorUserId: financeUserId,
      invoiceId: draftId,
    });
    expect(draftRes.ok).toBe(false);
    expect(draftRes.httpStatus).toBe(403);

    // Lintas organisasi ditolak 404
    const crossOrgRes = await generateApprovedInvoicePdf(supabase, {
      orgId: otherOrgId,
      companyName: "PT Kompetitor",
      actorUserId: ownerUserId,
      invoiceId: approvedId,
    });
    expect(crossOrgRes.ok).toBe(false);
    expect(crossOrgRes.httpStatus).toBe(404);

    // Approved berhasil + %PDF-1.4 + audit_logs
    const approvedRes = await generateApprovedInvoicePdf(supabase, {
      orgId,
      companyName: "PT Nusantara Tour & Villa",
      actorUserId: financeUserId,
      invoiceId: approvedId,
    });
    expect(approvedRes.ok).toBe(true);
    expect(approvedRes.data?.fileName).toMatch(/^invoice-bali-012-2026-12-12-.*\.pdf$/);
    expect(approvedRes.data?.buffer.subarray(0, 8).toString("latin1")).toBe(
      "%PDF-1.4",
    );
    expect(
      approvedRes.data?.buffer.toString("latin1").includes("%%EOF"),
    ).toBe(true);

    // Sent berhasil + %PDF-1.4 + audit_logs
    const sentRes = await generateApprovedInvoicePdf(supabase, {
      orgId,
      companyName: "PT Nusantara Tour & Villa",
      actorUserId: ownerUserId,
      invoiceId: sentId,
    });
    expect(sentRes.ok).toBe(true);
    expect(sentRes.data?.buffer.subarray(0, 8).toString("latin1")).toBe(
      "%PDF-1.4",
    );

    const pdfLogs = db.tables.audit_logs.filter(
      (l) => l.action === "download_invoice_pdf",
    );
    expect(pdfLogs.length).toBe(2);
    expect(pdfLogs.map((l) => l.entity_id)).toEqual([approvedId, sentId]);
  });

  // ============================================================================
  // F15: TUTUP PERIODE & PERIOD LOCK
  // ============================================================================

  it("F15 Tutup Periode & Period Lock: Finance ditolak, periode kotor ditolak, Owner menutup periode bersih, seluruh mutasi di 2026-11 ditolak, sedangkan mutasi di 2026-12 berhasil", async () => {
    const supabase = db.asClient();

    // Siapkan data periode 2026-11 dengan 1 nota menggantung + 1 invoice draft terlebih dahulu
    const hangingNovReceiptId = db.nextUuid();
    const draftNovInvoiceId = db.nextUuid();
    db.tables.receipts.push({
      id: hangingNovReceiptId,
      org_id: orgId,
      staff_id: staffId,
      cost_center_id: ccId,
      vendor_id: null,
      receipt_number: "NOV-HANG",
      doc_date: "2026-11-10",
      total_amount: 120_000,
      category: "konsumsi",
      payment_method: "cash",
      status: "needs_review",
      flag: "yellow",
      source: "telegram_image",
    });
    db.tables.invoices.push({
      id: draftNovInvoiceId,
      org_id: orgId,
      cost_center_id: ccId,
      type: "dp",
      client_name: "Klien Nov Draft",
      amount: 1_000_000,
      issued_date: "2026-11-12",
      status: "draft",
      notes: null,
    });

    // 1. Finance tidak boleh menutup periode
    const financeClose = await closePeriod(supabase, {
      orgId,
      actorUserId: financeUserId,
      actorRole: "finance",
      month: "2026-11",
    });
    expect(financeClose.ok).toBe(false);
    expect(financeClose.error).toMatch(/Pemilik Usaha/i);

    // 2. Owner menutup periode yang masih kotor (nota menggantung + invoice draft) -> ditolak
    const dirtyClose = await closePeriod(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      month: "2026-11",
    });
    expect(dirtyClose.ok).toBe(false);
    expect(dirtyClose.error).toMatch(/nota menggantung|invoice masih draf/i);

    // Bersihkan periode 2026-11 agar siap ditutup
    db.tables.receipts = db.tables.receipts.map((r) =>
      r.id === hangingNovReceiptId ? { ...r, status: "approved" } : r,
    );
    db.tables.invoices = db.tables.invoices.map((inv) =>
      inv.id === draftNovInvoiceId ? { ...inv, status: "approved" } : inv,
    );

    // 3. Owner menutup periode 2026-11 yang bersih -> berhasil
    const cleanClose = await closePeriod(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      month: "2026-11",
      reason: "Tutup buku November 2026",
    });
    expect(cleanClose.ok).toBe(true);
    expect(cleanClose.data?.month).toBe("2026-11");

    const periodRow = db.tables.periods.find(
      (p) => p.org_id === orgId && p.month === "2026-11",
    );
    expect(periodRow?.status).toBe("closed");
    expect(
      db.tables.audit_logs.some(
        (l) => l.action === "close_period" && l.entity_id === periodRow?.id,
      ),
    ).toBe(true);

    // 4. Setelah 2026-11 terkunci, siapkan objek uji di 2026-11 & 2026-12 untuk verifikasi semua 7 titik mutasi
    const lockedReceiptId = db.nextUuid();
    const openReceiptId = db.nextUuid();
    db.tables.receipts.push(
      {
        id: lockedReceiptId,
        org_id: orgId,
        staff_id: staffId,
        cost_center_id: ccId,
        vendor_id: null,
        receipt_number: "NOV-LOCK",
        doc_date: "2026-11-15",
        total_amount: 150_000,
        category: "konsumsi",
        payment_method: "transfer",
        status: "needs_review",
        flag: "yellow",
        source: "telegram_image",
      },
      {
        id: openReceiptId,
        org_id: orgId,
        staff_id: staffId,
        cost_center_id: ccId,
        vendor_id: null,
        receipt_number: "DEC-OPEN",
        doc_date: "2026-12-15",
        total_amount: 150_000,
        category: "konsumsi",
        payment_method: "transfer",
        status: "needs_review",
        flag: "yellow",
        source: "telegram_image",
      },
    );

    const lockedBankTxnId = db.nextUuid();
    const openBankTxnId = db.nextUuid();
    db.tables.bank_transactions.push(
      {
        id: lockedBankTxnId,
        org_id: orgId,
        txn_date: "2026-11-16",
        description: "Transfer keluar Nov",
        debit: 150_000,
        credit: 0,
      },
      {
        id: openBankTxnId,
        org_id: orgId,
        txn_date: "2026-12-16",
        description: "Transfer keluar Des",
        debit: 150_000,
        credit: 0,
      },
    );

    const openInvoiceId = db.nextUuid();
    db.tables.invoices.push({
      id: openInvoiceId,
      org_id: orgId,
      cost_center_id: ccId,
      type: "dp",
      client_name: "Klien Des",
      amount: 2_000_000,
      issued_date: "2026-12-10",
      status: "draft",
      notes: null,
    });

    // Semua mutasi pada 2026-11 harus ditolak dengan pesan terkunci
    const lockedDecide = await decideReceipt(supabase, {
      orgId,
      receiptId: lockedReceiptId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      actorPhone: null,
      action: "approve",
      reason: "Coba setujui di periode terkunci",
    });
    expect(lockedDecide.ok).toBe(false);
    if (!lockedDecide.ok) {
      expect(lockedDecide.code).toBe("FORBIDDEN");
      expect(lockedDecide.error).toMatch(/sudah ditutup dan terkunci/i);
    }

    const lockedEdit = await updateReceiptFields(supabase, {
      orgId,
      receiptId: lockedReceiptId,
      actorUserId: ownerUserId,
      vendorName: "Vendor Baru",
      receiptNumber: "NOV-LOCK-2",
      docDate: "2026-11-15",
      costCenterId: ccId,
      category: "konsumsi",
      totalAmount: 150_000,
      paymentMethod: "transfer",
      reason: "Coba edit di periode terkunci",
    });
    expect(lockedEdit.ok).toBe(false);
    if (!lockedEdit.ok) {
      expect(lockedEdit.error).toMatch(/sudah ditutup dan terkunci/i);
    }

    const lockedCreateInv = await createInvoice(supabase, {
      orgId,
      actorUserId: ownerUserId,
      input: {
        costCenterId: ccId,
        type: "settlement",
        clientName: "Klien Nov Terkunci",
        amount: 3_000_000,
        issuedDate: "2026-11-20",
      },
    });
    expect(lockedCreateInv.ok).toBe(false);
    expect(lockedCreateInv.error).toMatch(/sudah ditutup dan terkunci/i);

    const lockedTransitionInv = await transitionInvoiceStatus(supabase, {
      orgId,
      actorUserId: ownerUserId,
      invoiceId: draftNovInvoiceId,
      nextStatus: "sent",
    });
    expect(lockedTransitionInv.ok).toBe(false);
    expect(lockedTransitionInv.error).toMatch(/sudah ditutup dan terkunci/i);

    const lockedMatch = await confirmReconciliationMatch(supabase, {
      orgId,
      actorUserId: ownerUserId,
      bankTransactionId: lockedBankTxnId,
      receiptId: lockedReceiptId,
      invoiceId: null,
    });
    expect(lockedMatch.ok).toBe(false);
    expect(lockedMatch.error).toMatch(/sudah ditutup dan terkunci/i);

    const lockedCash = await markReceiptAsCash(supabase, {
      orgId,
      actorUserId: ownerUserId,
      receiptId: lockedReceiptId,
    });
    expect(lockedCash.ok).toBe(false);
    expect(lockedCash.error).toMatch(/sudah ditutup dan terkunci/i);

    const lockedBudget = await upsertBudget(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      costCenterId: ccId,
      category: "akomodasi",
      month: "2026-11",
      amount: 4_000_000,
      reason: "Coba ubah anggaran Nov terkunci",
    });
    expect(lockedBudget.ok).toBe(false);
    if (!lockedBudget.ok) {
      expect(lockedBudget.error).toMatch(/sudah ditutup dan terkunci/i);
    }

    // 5. Mutasi yang sama pada periode terbuka 2026-12 tetap berhasil
    const openEdit = await updateReceiptFields(supabase, {
      orgId,
      receiptId: openReceiptId,
      actorUserId: ownerUserId,
      vendorName: "Warung Bali Terbuka",
      receiptNumber: "DEC-OPEN-1",
      docDate: "2026-12-15",
      costCenterId: ccId,
      category: "konsumsi",
      totalAmount: 150_000,
      paymentMethod: "transfer",
      reason: "Koreksi vendor periode terbuka",
    });
    expect(openEdit.ok).toBe(true);

    const openDecide = await decideReceipt(supabase, {
      orgId,
      receiptId: openReceiptId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      actorPhone: null,
      action: "approve",
      reason: "Setujui nota periode terbuka",
    });
    expect(openDecide.ok).toBe(true);

    const openCreateInv = await createInvoice(supabase, {
      orgId,
      actorUserId: ownerUserId,
      input: {
        costCenterId: ccId,
        type: "addon",
        clientName: "Klien Des Baru",
        amount: 750_000,
        issuedDate: "2026-12-20",
      },
    });
    expect(openCreateInv.ok).toBe(true);

    const openTransitionInv = await transitionInvoiceStatus(supabase, {
      orgId,
      actorUserId: ownerUserId,
      invoiceId: openInvoiceId,
      nextStatus: "approved",
    });
    expect(openTransitionInv.ok).toBe(true);

    const openMatch = await confirmReconciliationMatch(supabase, {
      orgId,
      actorUserId: ownerUserId,
      bankTransactionId: openBankTxnId,
      receiptId: openReceiptId,
      invoiceId: null,
    });
    expect(openMatch.ok).toBe(true);

    const openCash = await markReceiptAsCash(supabase, {
      orgId,
      actorUserId: ownerUserId,
      receiptId: openReceiptId,
    });
    expect(openCash.ok).toBe(true);

    const openBudget = await upsertBudget(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      costCenterId: ccId,
      category: "akomodasi",
      month: "2026-12",
      amount: 4_000_000,
      reason: "Anggaran Des terbuka",
    });
    expect(openBudget.ok).toBe(true);
  });

  // ============================================================================
  // OWNER SETTINGS RBAC (/settings)
  // ============================================================================

  it("Owner Settings RBAC: Finance diblokir di semua 4 mutasi pengaturan, Owner berhasil & seluruhnya tercatat di audit_logs", async () => {
    const supabase = db.asClient();

    const thresholdPayload = {
      markup_warn_pct: 12,
      markup_red_pct: 25,
      markup_min_diff_idr: 15_000,
      budget_info_pct: 75,
      budget_warn_pct: 90,
      budget_red_pct: 100,
      min_confidence: 0.75,
      high_value_threshold_idr: 1_500_000,
      phash_max_distance: 8,
      max_receipt_age_days: 30,
    };

    // Finance ditolak pada keempat fungsi pengaturan
    const finStaff = await upsertStaffMember(supabase, {
      orgId,
      actorUserId: financeUserId,
      actorRole: "finance",
      name: "Siti Guide",
      phone: "6281234567890",
      telegramUserId: "9002",
      activeCostCenterId: ccId,
      isActive: true,
      reason: "Tambah staf",
    });
    expect(finStaff.ok).toBe(false);

    const finCostCenter = await createCostCenter(supabase, {
      orgId,
      actorUserId: financeUserId,
      actorRole: "finance",
      type: "villa",
      code: "VILA-CANGGU",
      name: "Vila Canggu Oasis",
      reason: "Tambah vila baru",
    });
    expect(finCostCenter.ok).toBe(false);

    const finRefPrice = await upsertReferencePrice(supabase, {
      orgId,
      actorUserId: financeUserId,
      actorRole: "finance",
      itemName: "Nasi Kotak",
      unit: "kotak",
      price: 35_000,
      validFrom: "2026-12-01",
      reason: "Set harga acuan nasi kotak",
    });
    expect(finRefPrice.ok).toBe(false);

    const finThresholds = await updateAuditThresholds(supabase, {
      orgId,
      actorUserId: financeUserId,
      actorRole: "finance",
      settings: thresholdPayload,
      reason: "Sesuaikan ambang audit",
    });
    expect(finThresholds.ok).toBe(false);

    // Owner berhasil pada keempat fungsi pengaturan & menulis audit_logs
    const auditLogsBefore = db.tables.audit_logs.length;

    const ownerStaff = await upsertStaffMember(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      name: "Siti Guide",
      phone: "6281234567890",
      telegramUserId: "9002",
      activeCostCenterId: ccId,
      isActive: true,
      reason: "Tambah pemandu wisata baru",
    });
    expect(ownerStaff.ok).toBe(true);
    expect(ownerStaff.data?.staffId).toBeTruthy();

    const ownerCostCenter = await createCostCenter(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      type: "villa",
      code: "VILA-CANGGU",
      name: "Vila Canggu Oasis",
      reason: "Tambah unit vila baru",
    });
    expect(ownerCostCenter.ok).toBe(true);
    expect(ownerCostCenter.data?.costCenterId).toBeTruthy();

    const ownerRefPrice = await upsertReferencePrice(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      itemName: "Nasi Kotak",
      unit: "kotak",
      price: 35_000,
      validFrom: "2026-12-01",
      reason: "Set harga acuan nasi kotak",
    });
    expect(ownerRefPrice.ok).toBe(true);
    expect(ownerRefPrice.data?.referencePriceId).toBeTruthy();

    const ownerThresholds = await updateAuditThresholds(supabase, {
      orgId,
      actorUserId: ownerUserId,
      actorRole: "owner",
      settings: thresholdPayload,
      reason: "Sesuaikan ambang audit Q4",
    });
    expect(ownerThresholds.ok).toBe(true);

    const newLogs = db.tables.audit_logs.slice(auditLogsBefore);
    expect(newLogs.map((l) => l.action)).toEqual([
      "upsert_staff",
      "create_cost_center",
      "upsert_reference_price",
      "update_audit_thresholds",
    ]);
  });
});

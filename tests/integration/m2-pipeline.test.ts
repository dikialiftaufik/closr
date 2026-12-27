import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ExtractionFailedError } from "@/ai/extract";
import { PROMPT_VERSION, type Extraction } from "@/ai/schemas";
import { BOT_MESSAGES } from "@/channels/messages";
import type { ChannelAdapter, IncomingMessage } from "@/channels/types";
import {
  processIncomingMessage,
  type PipelineDeps,
} from "@/db/receipt-pipeline";

type Row = Record<string, unknown>;

interface MockDbError {
  code?: string;
  message: string;
}

interface MockDbResult<T = unknown> {
  data: T;
  error: MockDbError | null;
}

type TableName =
  | "organizations"
  | "members"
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
  | "periods"
  | "report_templates";

class InMemorySupabaseMock {
  readonly tables: Record<TableName, Row[]> = {
    organizations: [],
    members: [],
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
    periods: [],
    report_templates: [],
  };

  readonly uploadedFiles: Array<{
    bucket: string;
    path: string;
    sizeBytes: number;
  }> = [];

  private idCounters: Record<string, number> = {};

  nextId(prefix: string): string {
    const next = (this.idCounters[prefix] ?? 0) + 1;
    this.idCounters[prefix] = next;
    return `${prefix}-${next}`;
  }

  from(table: TableName): MockQueryBuilder {
    return new MockQueryBuilder(this, table);
  }

  readonly storage = {
    from: (bucket: string) => ({
      upload: async (path: string, buffer: Buffer) => {
        this.uploadedFiles.push({
          bucket,
          path,
          sizeBytes: buffer.byteLength,
        });
        return { data: { path }, error: null };
      },
      createSignedUrl: async (path: string) => ({
        data: { signedUrl: `https://example.supabase.co/signed/${path}` },
        error: null,
      }),
    }),
  };

  asSupabaseClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

class MockQueryBuilder implements PromiseLike<MockDbResult> {
  private operation: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private filters: Array<(row: Row) => boolean> = [];
  private orderBy: { col: string; ascending: boolean } | null = null;
  private limitCount: number | null = null;
  private returnRowsAfterMutation = false;

  constructor(
    private readonly db: InMemorySupabaseMock,
    private readonly table: TableName,
  ) {}

  select(_columns?: string): this {
    void _columns;
    if (this.operation === "insert" || this.operation === "update") {
      this.returnRowsAfterMutation = true;
    } else {
      this.operation = "select";
    }
    return this;
  }

  insert(values: Row | Row[]): this {
    this.operation = "insert";
    this.payload = values;
    return this;
  }

  update(values: Row): this {
    this.operation = "update";
    this.payload = values;
    return this;
  }

  delete(): this {
    this.operation = "delete";
    return this;
  }

  eq(col: string, val: unknown): this {
    this.filters.push((row) => row[col] === val);
    return this;
  }

  in(col: string, vals: unknown[]): this {
    this.filters.push((row) => vals.includes(row[col]));
    return this;
  }

  ilike(col: string, pattern: string): this {
    const escaped = pattern
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/%/g, ".*")
      .replace(/_/g, ".");
    const regex = new RegExp(`^${escaped}$`, "i");
    this.filters.push((row) => {
      const val = row[col];
      return typeof val === "string" && regex.test(val);
    });
    return this;
  }

  or(expr: string): this {
    const clauses = expr
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);

    this.filters.push((row) =>
      clauses.some((clause) => {
        const match = /^([^.]+)\.eq\.(.*)$/.exec(clause);
        if (!match || !match[1]) return false;
        const col = match[1];
        const expected = match[2] ?? "";
        const actual = row[col];
        return actual !== null && actual !== undefined && String(actual) === expected;
      }),
    );
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }): this {
    this.orderBy = { col, ascending: opts?.ascending ?? true };
    return this;
  }

  limit(n: number): this {
    this.limitCount = n;
    return this;
  }

  async single(): Promise<MockDbResult<Row>> {
    const result = this.execute();
    if (result.error) {
      return { data: null as unknown as Row, error: result.error };
    }
    const rows = Array.isArray(result.data) ? result.data : [];
    const first = rows[0];
    if (!first) {
      return {
        data: null as unknown as Row,
        error: { code: "PGRST116", message: "Row not found" },
      };
    }
    return { data: first, error: null };
  }

  async maybeSingle(): Promise<MockDbResult<Row | null>> {
    const result = this.execute();
    if (result.error) {
      return { data: null, error: result.error };
    }
    const rows = Array.isArray(result.data) ? result.data : [];
    return { data: rows[0] ?? null, error: null };
  }

  then<TResult1 = MockDbResult, TResult2 = never>(
    onfulfilled?:
      | ((value: MockDbResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?:
      | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
      | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }

  private matches(row: Row): boolean {
    return this.filters.every((fn) => fn(row));
  }

  private execute(): MockDbResult<Row[]> {
    const tableRows = this.db.tables[this.table];

    if (this.operation === "insert") {
      const items = Array.isArray(this.payload)
        ? this.payload
        : this.payload
          ? [this.payload]
          : [];
      const inserted: Row[] = [];

      for (const item of items) {
        if (this.table === "messages") {
          const duplicate = tableRows.some(
            (existing) =>
              existing.org_id === item.org_id &&
              existing.provider_message_id === item.provider_message_id,
          );
          if (duplicate) {
            return {
              data: [],
              error: {
                code: "23505",
                message: "duplicate key value violates unique constraint",
              },
            };
          }
        }

        if (this.table === "vendors") {
          const duplicate = tableRows.some(
            (existing) =>
              existing.org_id === item.org_id &&
              existing.normalized_name === item.normalized_name,
          );
          if (duplicate) {
            return {
              data: [],
              error: {
                code: "23505",
                message: "duplicate key value violates unique constraint",
              },
            };
          }
        }

        const seq = tableRows.length + inserted.length + 1;
        const row: Row = {
          id: typeof item.id === "string" ? item.id : this.db.nextId(this.table),
          created_at:
            typeof item.created_at === "string"
              ? item.created_at
              : new Date(1766448000000 + seq * 1000).toISOString(),
          ...item,
        };
        tableRows.push(row);
        inserted.push({ ...row });
      }

      return {
        data: this.returnRowsAfterMutation ? inserted : [],
        error: null,
      };
    }

    if (this.operation === "update") {
      const patch = !Array.isArray(this.payload) && this.payload ? this.payload : {};
      const updated: Row[] = [];
      for (const row of tableRows) {
        if (this.matches(row)) {
          Object.assign(row, patch);
          updated.push({ ...row });
        }
      }
      return {
        data: this.returnRowsAfterMutation ? updated : [],
        error: null,
      };
    }

    if (this.operation === "delete") {
      const remaining = tableRows.filter((row) => !this.matches(row));
      tableRows.length = 0;
      tableRows.push(...remaining);
      return { data: [], error: null };
    }

    let matched = tableRows.filter((row) => this.matches(row)).map((r) => ({ ...r }));

    if (this.orderBy) {
      const { col, ascending } = this.orderBy;
      matched.sort((a, b) => {
        const av = String(a[col] ?? "");
        const bv = String(b[col] ?? "");
        if (av === bv) return 0;
        const cmp = av < bv ? -1 : 1;
        return ascending ? cmp : -cmp;
      });
    }

    if (this.limitCount !== null) {
      matched = matched.slice(0, this.limitCount);
    }

    return { data: matched, error: null };
  }
}

function makeExtraction(overrides?: Partial<Extraction>): Extraction {
  return {
    doc_type: "receipt",
    vendor_name: "Warung Made",
    receipt_number: "WM-101",
    doc_date: "2026-12-23",
    items: [
      {
        raw_name: "Nasi Goreng",
        qty: 2,
        unit: "porsi",
        unit_price: 40000,
        amount: 80000,
      },
    ],
    subtotal: 80000,
    discount: 0,
    tax_and_fee: 0,
    total_amount: 80000,
    payment_method: "cash",
    category_hint: "konsumsi",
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

function createPhotoIncoming(
  messageIdNum: number,
  caption?: string,
): IncomingMessage {
  return {
    channel: "telegram",
    providerMessageId: `tg:9001:${messageIdNum}`,
    senderId: "9001",
    chatId: "9001",
    type: "image",
    mediaId: `file-${messageIdNum}`,
    mimeType: "image/png",
    caption,
    receivedAt: "2026-12-23T08:00:00.000Z",
  };
}

function createTextIncoming(messageIdNum: number, text: string): IncomingMessage {
  return {
    channel: "telegram",
    providerMessageId: `tg:9001:${messageIdNum}`,
    senderId: "9001",
    chatId: "9001",
    type: "text",
    text,
    receivedAt: "2026-12-23T08:05:00.000Z",
  };
}

describe("M2 intake pipeline integration", () => {
  let pngBuffer: Buffer;
  let db: InMemorySupabaseMock;
  let sentReplies: Array<{ chatId: string; text: string; replyTo?: string }>;
  let adapter: ChannelAdapter;

  beforeAll(async () => {
    pngBuffer = await sharp({
      create: {
        width: 10,
        height: 10,
        channels: 3,
        background: { r: 240, g: 240, b: 240 },
      },
    })
      .png()
      .toBuffer();
  });

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
    vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret-key");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "receipts");

    db = new InMemorySupabaseMock();
    db.tables.organizations.push({
      id: "org-1",
      name: "PT Nusantara Tour",
      settings: {},
    });
    db.tables.staff.push({
      id: "staff-1",
      org_id: "org-1",
      name: "Made Driver",
      telegram_user_id: "9001",
      phone: "6281200000101",
      is_active: true,
      active_cost_center_id: null,
      consent_at: "2026-12-01T00:00:00.000Z",
    });
    db.tables.cost_centers.push({
      id: "cc-bali-012",
      org_id: "org-1",
      type: "trip",
      code: "BALI-012",
      name: "Trip Ubud 3H2M",
      start_date: "2026-12-22",
      end_date: "2026-12-25",
      is_active: true,
    });
    db.tables.budgets.push({
      id: "budget-bali-konsumsi",
      org_id: "org-1",
      cost_center_id: "cc-bali-012",
      category: "konsumsi",
      month: null,
      amount: 2000000,
    });

    sentReplies = [];
    adapter = {
      channel: "telegram",
      verifyWebhook: () => true,
      parseIncoming: () => null,
      downloadMedia: async () => ({
        buffer: pngBuffer,
        mimeType: "image/png",
        sizeBytes: pngBuffer.byteLength,
      }),
      sendText: async (chatId, text, replyTo) => {
        sentReplies.push({ chatId, text, replyTo });
      },
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("T-02: ignores duplicate provider_message_id without creating extra receipt or reply", async () => {
    const extractFn: NonNullable<PipelineDeps["extractFn"]> = vi.fn(async () => ({
      data: makeExtraction(),
      model: "gemini-test",
      promptVersion: PROMPT_VERSION,
    }));

    const deps: PipelineDeps = {
      supabase: db.asSupabaseClient(),
      adapter,
      extractFn,
    };

    const incoming = createPhotoIncoming(1, "BALI-012");
    const first = await processIncomingMessage(deps, incoming);
    const second = await processIncomingMessage(deps, incoming);

    expect(first.status).toBe("processed");
    expect(first.receiptId).toBeDefined();
    expect(second).toEqual({ status: "duplicate_ignored" });

    expect(db.tables.receipts).toHaveLength(1);
    expect(sentReplies).toHaveLength(1);
    expect(extractFn).toHaveBeenCalledTimes(1);
  });

  it("T-10: marks unreadable receipt as needs_clarification and updates the same receipt on retake photo", async () => {
    const extractFn: NonNullable<PipelineDeps["extractFn"]> = vi
      .fn()
      .mockResolvedValueOnce({
        data: makeExtraction({
          total_amount: null,
          quality: {
            is_readable: false,
            is_handwritten: false,
            is_cropped: true,
            has_visible_edits: false,
          },
          unreadable_fields: ["total_amount"],
          confidence: 0.3,
        }),
        model: "gemini-test",
        promptVersion: PROMPT_VERSION,
      })
      .mockResolvedValueOnce({
        data: makeExtraction({
          total_amount: 125000,
          subtotal: 125000,
          items: [
            {
              raw_name: "Nasi Campur",
              qty: 5,
              unit: "porsi",
              unit_price: 25000,
              amount: 125000,
            },
          ],
          doc_date: "2026-12-23",
          cost_center_code: "BALI-012",
        }),
        model: "gemini-test",
        promptVersion: PROMPT_VERSION,
      });

    const deps: PipelineDeps = {
      supabase: db.asSupabaseClient(),
      adapter,
      extractFn,
    };

    const firstRes = await processIncomingMessage(
      deps,
      createPhotoIncoming(10, "BALI-012"),
    );

    expect(firstRes.status).toBe("processed");
    expect(firstRes.receiptId).toBeDefined();
    expect(db.tables.receipts).toHaveLength(1);
    expect(db.tables.receipts[0]).toMatchObject({
      id: firstRes.receiptId,
      status: "needs_clarification",
      total_amount: null,
    });
    expect(sentReplies[0]?.text).toBe(BOT_MESSAGES.retakePhoto);

    const retakeRes = await processIncomingMessage(
      deps,
      createPhotoIncoming(11, "BALI-012"),
    );

    expect(retakeRes.status).toBe("processed");
    expect(retakeRes.receiptId).toBe(firstRes.receiptId);
    expect(db.tables.receipts).toHaveLength(1);
    expect(db.tables.receipts[0]).toMatchObject({
      id: firstRes.receiptId,
      status: "auto_recorded",
      total_amount: 125000,
    });
    expect(sentReplies[1]?.text).toContain("✅ Tercatat");
  });

  it("T-11: requests cost center when missing (Q-09) and auto-records same receipt after text reply", async () => {
    const extractFn: NonNullable<PipelineDeps["extractFn"]> = vi.fn(async () => ({
      data: makeExtraction({
        total_amount: 185000,
        subtotal: 185000,
        items: [
          {
            raw_name: "Nasi Kotak",
            qty: 5,
            unit: "porsi",
            unit_price: 37000,
            amount: 185000,
          },
        ],
        doc_date: "2026-12-23",
        cost_center_code: null,
      }),
      model: "gemini-test",
      promptVersion: PROMPT_VERSION,
    }));

    const deps: PipelineDeps = {
      supabase: db.asSupabaseClient(),
      adapter,
      extractFn,
    };

    const photoRes = await processIncomingMessage(deps, createPhotoIncoming(20));

    expect(photoRes.status).toBe("processed");
    expect(photoRes.receiptId).toBeDefined();
    expect(db.tables.receipts[0]).toMatchObject({
      id: photoRes.receiptId,
      status: "needs_clarification",
      flag: "yellow",
      cost_center_id: null,
    });
    expect(db.tables.audit_findings).toContainEqual(
      expect.objectContaining({
        receipt_id: photoRes.receiptId,
        rule_id: "Q-09",
      }),
    );
    expect(sentReplies[0]?.text).toContain("Rp185.000");
    expect(sentReplies[0]?.text).toContain("BALI-012");

    const clarifyRes = await processIncomingMessage(
      deps,
      createTextIncoming(21, "BALI-012"),
    );

    expect(clarifyRes).toEqual({
      status: "clarified",
      receiptId: photoRes.receiptId,
    });
    expect(db.tables.receipts).toHaveLength(1);
    expect(db.tables.receipts[0]).toMatchObject({
      id: photoRes.receiptId,
      status: "auto_recorded",
      flag: "green",
      cost_center_id: "cc-bali-012",
    });
    expect(sentReplies[1]?.text).toContain("✅ Tercatat");
    expect(sentReplies[1]?.text).toContain("Trip BALI-012");
  });

  it("T-14: marks receipt as failed and sends failedProcessing message when extraction fails", async () => {
    const extractFn: NonNullable<PipelineDeps["extractFn"]> = vi.fn(async () => {
      throw new ExtractionFailedError("Semua model gagal", {
        attempts: [
          { model: "gemini-primary", phase: "primary", error: "429 quota" },
          { model: "gemini-fallback", phase: "fallback", error: "503 unavailable" },
        ],
        lastError: new Error("503 unavailable"),
      });
    });

    const deps: PipelineDeps = {
      supabase: db.asSupabaseClient(),
      adapter,
      extractFn,
    };

    const res = await processIncomingMessage(deps, createPhotoIncoming(30, "BALI-012"));

    expect(res.status).toBe("failed");
    expect(res.receiptId).toBeDefined();
    expect(db.tables.receipts[0]).toMatchObject({
      id: res.receiptId,
      status: "failed",
      flag: "yellow",
    });
    expect(db.tables.audit_logs).toContainEqual(
      expect.objectContaining({
        entity_id: res.receiptId,
        action: "extraction_failed",
      }),
    );
    expect(sentReplies).toHaveLength(1);
    expect(sentReplies[0]?.text).toBe(BOT_MESSAGES.failedProcessing);
  });

  it("processes a PDF document receipt without sharp compression and uploads .pdf", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");
    const extractFn: NonNullable<PipelineDeps["extractFn"]> = vi.fn(async () => ({
      data: makeExtraction({
        total_amount: 185000,
        subtotal: 185000,
        items: [
          {
            raw_name: "Nasi Kotak",
            qty: 5,
            unit: "porsi",
            unit_price: 37000,
            amount: 185000,
          },
        ],
        cost_center_code: "BALI-012",
      }),
      model: "gemini-test",
      promptVersion: PROMPT_VERSION,
    }));

    const pdfAdapter: ChannelAdapter = {
      ...adapter,
      downloadMedia: async () => ({
        buffer: pdfBuffer,
        mimeType: "application/pdf",
        sizeBytes: pdfBuffer.byteLength,
      }),
    };

    const res = await processIncomingMessage(
      {
        supabase: db.asSupabaseClient(),
        adapter: pdfAdapter,
        extractFn,
      },
      {
        channel: "telegram",
        providerMessageId: "tg:9001:99",
        senderId: "9001",
        chatId: "9001",
        type: "document",
        mediaId: "pdf-file-99",
        mimeType: "application/pdf",
        caption: "BALI-012",
        receivedAt: "2026-12-23T08:00:00.000Z",
      },
    );

    expect(res.status).toBe("processed");
    expect(db.tables.receipts[0]).toMatchObject({
      id: res.receiptId,
      status: "auto_recorded",
      image_phash: null,
    });
    expect(String(db.tables.receipts[0]?.file_path)).toMatch(/\.pdf$/);
    expect(extractFn).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: "application/pdf" }),
    );
    expect(sentReplies[0]?.text).toContain("✅ Tercatat");
  });

  it("handles distinct /start, /help, /tips, /trip, /status, /summary, role-aware finance commands, and human casual replies", async () => {
    const deps: PipelineDeps = {
      supabase: db.asSupabaseClient(),
      adapter,
    };

    // 1. /start: sapaan hangat netral (tanpa nama staf) + tampilkan kode trip aktif, TANPA daftar /start
    await processIncomingMessage(deps, createTextIncoming(201, "/start"));
    const startReply = sentReplies[0]?.text ?? "";
    expect(startReply).toContain("Halo! 👋");
    expect(startReply).not.toContain("Made");
    expect(startReply).toContain("BALI-012");
    expect(startReply).not.toContain("/start");
    expect(startReply).toContain("/help");

    // 2. /help: berbeda dari /start & /tips, terkategorisasi, mencakup /invoice /report /close /summary, tanpa /start
    await processIncomingMessage(deps, createTextIncoming(202, "/help"));
    const helpReply = sentReplies[1]?.text ?? "";
    expect(helpReply).not.toBe(startReply);
    expect(helpReply).not.toContain("/start");
    expect(helpReply).toContain("Catat Pengeluaran");
    expect(helpReply).toContain("Cek Nota & Trip");
    expect(helpReply).toContain("Keuangan & Laporan");
    expect(helpReply).toContain("/summary");
    expect(helpReply).toContain("/invoice");
    expect(helpReply).toContain("/report");
    expect(helpReply).toContain("/close");
    expect(helpReply).toContain("/tips");

    // 3. /tips: fokus kualitas bukti, berbeda dari /help
    await processIncomingMessage(deps, createTextIncoming(203, "/tips"));
    const tipsReply = sentReplies[2]?.text ?? "";
    expect(tipsReply).not.toBe(helpReply);
    expect(tipsReply).toContain("langsung kebaca akurat");

    // 4. /trip & /status & /summary untuk staf lapangan
    await processIncomingMessage(deps, createTextIncoming(204, "/trip"));
    expect(sentReplies[3]?.text).toContain("BALI-012");

    await processIncomingMessage(deps, createTextIncoming(205, "/status"));
    expect(sentReplies[4]?.text).toContain("belum pernah kirim nota");

    await processIncomingMessage(deps, createTextIncoming(206, "/summary"));
    expect(sentReplies[5]?.text).toContain("Belum ada nota");

    // 5. /invoice /report /close untuk staf biasa (bukan member dashboard)
    await processIncomingMessage(deps, createTextIncoming(207, "/invoice"));
    expect(sentReplies[6]?.text).toContain("tim keuangan & pemilik usaha");

    await processIncomingMessage(deps, createTextIncoming(208, "/report"));
    expect(sentReplies[7]?.text).toContain("dashboard web Closr");

    await processIncomingMessage(deps, createTextIncoming(209, "/close"));
    expect(sentReplies[8]?.text).toContain("dashboard web Closr");

    // 6. Sapaan santai & ucapan terima kasih tidak membuang pesan onboarding panjang dan tidak menyebut nama staf
    await processIncomingMessage(deps, createTextIncoming(210, "Halo"));
    expect(sentReplies[9]?.text).toContain("Halo! 👋");
    expect(sentReplies[9]?.text).not.toContain("Made");
    expect(sentReplies[9]?.text).not.toBe(startReply);

    await processIncomingMessage(deps, createTextIncoming(211, "Makasih"));
    expect(sentReplies[10]?.text).toContain("Sama-sama");
    expect(sentReplies[10]?.text).not.toContain("Made");

    // 7. Jika nomor pengirim juga terdaftar di members (Owner/Finance), /invoice, /report, /close memberi ringkasan live
    db.tables.members.push({
      id: "member-owner-1",
      org_id: "org-1",
      role: "owner",
      full_name: "Made Owner",
      phone: "6281200000101",
    });
    db.tables.invoices.push({
      id: "inv-1",
      org_id: "org-1",
      status: "approved",
      amount: 8000000,
      issued_date: "2026-12-20",
    });
    db.tables.periods.push({
      id: "per-1",
      org_id: "org-1",
      month: "2026-11",
      status: "closed",
    });

    await processIncomingMessage(deps, createTextIncoming(212, "/invoice"));
    expect(sentReplies[11]?.text).toContain("Rp8.000.000");
    expect(sentReplies[11]?.text).toContain("Disetujui");

    await processIncomingMessage(deps, createTextIncoming(213, "/report"));
    expect(sentReplies[12]?.text).toContain("Ringkasan keuangan sementara");

    await processIncomingMessage(deps, createTextIncoming(214, "/close"));
    expect(sentReplies[13]?.text).toContain("Status tutup buku");
  });

  it("sends instant processing ack and edits it in-place when adapter supports editText", async () => {
    const editedReplies: Array<{ chatId: string; messageId: string; text: string }> = [];
    const adapterWithEdit: ChannelAdapter = {
      ...adapter,
      sendText: async (chatId, text, replyTo) => {
        sentReplies.push({ chatId, text, replyTo });
        return `ack-${sentReplies.length}`;
      },
      editText: async (chatId, messageId, text) => {
        editedReplies.push({ chatId, messageId, text });
      },
    };

    const deps: PipelineDeps = {
      supabase: db.asSupabaseClient(),
      adapter: adapterWithEdit,
      extractFn: async () => ({
        data: makeExtraction({
          vendor_name: "Kedai Rizqi Maulana",
          cost_center_code: "BALI-012",
        }),
        model: "gemini-3.5-flash-lite",
        promptVersion: PROMPT_VERSION,
      }),
    };

    const result = await processIncomingMessage(deps, {
      channel: "telegram",
      providerMessageId: "tg:9001:301",
      senderId: "9001",
      chatId: "9001",
      type: "image",
      mediaId: "media-fast-1",
      mimeType: "image/jpeg",
      caption: "BALI-012",
      receivedAt: "2026-12-27T01:35:00.000Z",
    });

    expect(result.status).toBe("processed");
    expect(sentReplies).toHaveLength(1);
    expect(sentReplies[0]?.text).toBe(BOT_MESSAGES.processingReceipt);
    expect(editedReplies).toHaveLength(1);
    expect(editedReplies[0]?.messageId).toBe("ack-1");
    expect(editedReplies[0]?.text).toContain("Tercatat");
    expect(editedReplies[0]?.text).toContain("Kedai Rizqi Maulana");
  });
});

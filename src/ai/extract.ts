import {
  GoogleGenAI,
  Type,
  type GenerateContentParameters,
  type Schema,
  type SchemaUnion,
} from "@google/genai";
import {
  extractReceiptWithDeepSeek,
  extractTextExpenseWithDeepSeek,
  resolveDeepSeekConfig,
} from "./deepseek";
import { buildExtractionPromptV1, buildTextExpensePromptV1 } from "./prompts";
import { extractionSchema, PROMPT_VERSION, type Extraction } from "./schemas";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_TRANSIENT_RETRY_DELAY_MS = 600;

export const EXTRACTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    doc_type: {
      type: Type.STRING,
      enum: ["receipt", "invoice", "transfer_proof", "voice_expense", "not_a_receipt"],
    },
    vendor_name: { type: Type.STRING, nullable: true },
    receipt_number: { type: Type.STRING, nullable: true },
    doc_date: { type: Type.STRING, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          raw_name: { type: Type.STRING },
          qty: { type: Type.NUMBER, nullable: true },
          unit: { type: Type.STRING, nullable: true },
          unit_price: { type: Type.INTEGER, nullable: true },
          amount: { type: Type.INTEGER, nullable: true },
        },
        required: ["raw_name", "qty", "unit", "unit_price", "amount"],
      },
    },
    subtotal: { type: Type.INTEGER, nullable: true },
    discount: { type: Type.INTEGER, nullable: true },
    tax_and_fee: { type: Type.INTEGER, nullable: true },
    total_amount: { type: Type.INTEGER, nullable: true },
    payment_method: {
      type: Type.STRING,
      enum: ["cash", "transfer", "qris", "card"],
      nullable: true,
    },
    category_hint: {
      type: Type.STRING,
      enum: ["transport", "konsumsi", "akomodasi", "tiket", "operasional", "lainnya"],
      nullable: true,
    },
    cost_center_code: { type: Type.STRING, nullable: true },
    quality: {
      type: Type.OBJECT,
      properties: {
        is_readable: { type: Type.BOOLEAN },
        is_handwritten: { type: Type.BOOLEAN },
        is_cropped: { type: Type.BOOLEAN },
        has_visible_edits: { type: Type.BOOLEAN },
      },
      required: ["is_readable", "is_handwritten", "is_cropped", "has_visible_edits"],
    },
    unreadable_fields: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    confidence: { type: Type.NUMBER },
  },
  required: [
    "doc_type",
    "vendor_name",
    "receipt_number",
    "doc_date",
    "items",
    "subtotal",
    "discount",
    "tax_and_fee",
    "total_amount",
    "payment_method",
    "category_hint",
    "cost_center_code",
    "quality",
    "unreadable_fields",
    "confidence",
  ],
};

export interface GenAIResponseLike {
  text?: string | undefined;
}

export interface GenAIClientLike {
  models: {
    generateContent: (
      params: GenerateContentParameters,
    ) => Promise<GenAIResponseLike>;
  };
}

export interface ExtractionAttempt {
  model: string;
  phase: "primary" | "primary_retry" | "fallback" | "deepseek_fallback";
  error: string;
}

export class ExtractionFailedError extends Error {
  readonly attempts: ExtractionAttempt[];
  readonly lastError: unknown;

  constructor(
    message: string,
    details: { attempts: ExtractionAttempt[]; lastError: unknown },
  ) {
    super(message);
    this.name = "ExtractionFailedError";
    this.attempts = details.attempts;
    this.lastError = details.lastError;
  }
}

export interface ExtractReceiptInput<T = Extraction> {
  buffer: Buffer;
  mimeType: string;
  caption?: string | null;
  prompt?: string;
  promptVersion?: string;
  validate?: (raw: unknown) => T;
  responseSchema?: SchemaUnion | null;
  client?: GenAIClientLike;
  primaryModel?: string;
  fallbackModel?: string;
  retryDelayMs?: number;
  deepseekFallbackFn?: () => Promise<ExtractionResult<T>>;
}

export interface ExtractionResult<T> {
  data: T;
  model: string;
  promptVersion: string;
}

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/\s+#.*$/, "").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function resolveModels(input: {
  primaryModel?: string;
  fallbackModel?: string;
}): { primaryModel: string; fallbackModel: string } {
  const primaryModel =
    input.primaryModel ??
    cleanEnvValue(process.env.GEMINI_MODEL) ??
    DEFAULT_GEMINI_MODEL;
  const fallbackModel =
    input.fallbackModel ??
    cleanEnvValue(process.env.GEMINI_FALLBACK_MODEL) ??
    DEFAULT_GEMINI_FALLBACK_MODEL;
  return { primaryModel, fallbackModel };
}

function createDefaultClient(): GenAIClientLike {
  const apiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY wajib diisi untuk ekstraksi Gemini.");
  }
  return new GoogleGenAI({ apiKey });
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function parseJsonResponse(text: string | undefined): unknown {
  const trimmed = (text ?? "").trim();
  if (!trimmed) {
    throw new Error("Respons Gemini kosong.");
  }

  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const payload = fenceMatch?.[1] ?? trimmed;
  return JSON.parse(payload) as unknown;
}

type AttemptOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; kind: "api_error" | "validation_error"; error: unknown };

async function runExtractionAttempt<T>(params: {
  client: GenAIClientLike;
  model: string;
  contents: GenerateContentParameters["contents"];
  responseSchema: SchemaUnion | null;
  validate: (raw: unknown) => T;
}): Promise<AttemptOutcome<T>> {
  let response: GenAIResponseLike;
  try {
    response = await params.client.models.generateContent({
      model: params.model,
      contents: params.contents,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        ...(params.responseSchema !== null
          ? { responseSchema: params.responseSchema }
          : {}),
      },
    });
  } catch (error) {
    return { ok: false, kind: "api_error", error };
  }

  try {
    const parsed = parseJsonResponse(response.text);
    const data = params.validate(parsed);
    return { ok: true, data };
  } catch (error) {
    return { ok: false, kind: "validation_error", error };
  }
}

function isTransientApiError(error: unknown): boolean {
  const msg = formatErrorMessage(error).toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("timeout")
  );
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeGeminiWithRetryAndDeepSeekFallback<T>(params: {
  client: GenAIClientLike;
  primaryModel: string;
  fallbackModel: string;
  contents: GenerateContentParameters["contents"];
  responseSchema: SchemaUnion | null;
  promptVersion: string;
  validate: (raw: unknown) => T;
  retryDelayMs?: number;
  deepseekFallbackFn?: () => Promise<ExtractionResult<T>>;
  failureMessage: string;
}): Promise<ExtractionResult<T>> {
  const attempts: ExtractionAttempt[] = [];
  let lastError: unknown;

  const primaryAttempt = await runExtractionAttempt({
    client: params.client,
    model: params.primaryModel,
    contents: params.contents,
    responseSchema: params.responseSchema,
    validate: params.validate,
  });
  if (primaryAttempt.ok) {
    return {
      data: primaryAttempt.data,
      model: params.primaryModel,
      promptVersion: params.promptVersion,
    };
  }

  lastError = primaryAttempt.error;
  attempts.push({
    model: params.primaryModel,
    phase: "primary",
    error: formatErrorMessage(primaryAttempt.error),
  });

  const shouldRetryPrimary =
    primaryAttempt.kind === "validation_error" ||
    isTransientApiError(primaryAttempt.error);

  if (shouldRetryPrimary) {
    if (primaryAttempt.kind === "api_error") {
      await sleep(params.retryDelayMs ?? DEFAULT_TRANSIENT_RETRY_DELAY_MS);
    }
    const retryAttempt = await runExtractionAttempt({
      client: params.client,
      model: params.primaryModel,
      contents: params.contents,
      responseSchema: params.responseSchema,
      validate: params.validate,
    });
    if (retryAttempt.ok) {
      return {
        data: retryAttempt.data,
        model: params.primaryModel,
        promptVersion: params.promptVersion,
      };
    }

    lastError = retryAttempt.error;
    attempts.push({
      model: params.primaryModel,
      phase: "primary_retry",
      error: formatErrorMessage(retryAttempt.error),
    });
  }

  const fallbackAttempt = await runExtractionAttempt({
    client: params.client,
    model: params.fallbackModel,
    contents: params.contents,
    responseSchema: params.responseSchema,
    validate: params.validate,
  });
  if (fallbackAttempt.ok) {
    return {
      data: fallbackAttempt.data,
      model: params.fallbackModel,
      promptVersion: params.promptVersion,
    };
  }

  lastError = fallbackAttempt.error;
  attempts.push({
    model: params.fallbackModel,
    phase: "fallback",
    error: formatErrorMessage(fallbackAttempt.error),
  });

  if (params.deepseekFallbackFn) {
    try {
      return await params.deepseekFallbackFn();
    } catch (dsError) {
      lastError = dsError;
      const dsConfig = resolveDeepSeekConfig();
      attempts.push({
        model: dsConfig?.model ?? "deepseek-flash",
        phase: "deepseek_fallback",
        error: formatErrorMessage(dsError),
      });
    }
  }

  throw new ExtractionFailedError(params.failureMessage, {
    attempts,
    lastError,
  });
}

export function extractReceiptWithGemini(
  input: ExtractReceiptInput<Extraction> & { validate?: undefined },
): Promise<ExtractionResult<Extraction>>;
export function extractReceiptWithGemini<T>(
  input: ExtractReceiptInput<T> & { validate: (raw: unknown) => T },
): Promise<ExtractionResult<T>>;
export async function extractReceiptWithGemini<T = Extraction>(
  input: ExtractReceiptInput<T>,
): Promise<ExtractionResult<T>> {
  if (input.buffer.length === 0) {
    throw new Error("Buffer media kosong.");
  }

  const client = input.client ?? createDefaultClient();
  const { primaryModel, fallbackModel } = resolveModels(input);
  const prompt = input.prompt ?? buildExtractionPromptV1(input.caption);
  const promptVersion = input.promptVersion ?? PROMPT_VERSION;
  const validate: (raw: unknown) => T =
    input.validate ?? ((raw: unknown) => extractionSchema.parse(raw) as T);
  const responseSchema =
    input.responseSchema === undefined
      ? EXTRACTION_RESPONSE_SCHEMA
      : input.responseSchema;

  const contents: GenerateContentParameters["contents"] = [
    {
      inlineData: {
        mimeType: input.mimeType,
        data: input.buffer.toString("base64"),
      },
    },
    prompt,
  ];

  const deepseekConfig = resolveDeepSeekConfig();
  const deepseekFallbackFn =
    input.deepseekFallbackFn ??
    (deepseekConfig && !input.validate
      ? async () =>
          (await extractReceiptWithDeepSeek({
            buffer: input.buffer,
            mimeType: input.mimeType,
            prompt,
            promptVersion,
            caption: input.caption,
            config: deepseekConfig,
          })) as unknown as ExtractionResult<T>
      : undefined);

  return executeGeminiWithRetryAndDeepSeekFallback({
    client,
    primaryModel,
    fallbackModel,
    contents,
    responseSchema,
    promptVersion,
    validate,
    retryDelayMs: input.retryDelayMs,
    deepseekFallbackFn,
    failureMessage:
      "Ekstraksi bukti gagal setelah mencoba model utama dan model cadangan.",
  });
}

export interface ExtractTextExpenseInput {
  text: string;
  prompt?: string;
  promptVersion?: string;
  client?: GenAIClientLike;
  primaryModel?: string;
  fallbackModel?: string;
  retryDelayMs?: number;
  deepseekFallbackFn?: () => Promise<ExtractionResult<Extraction>>;
}

/**
 * Ekstraksi catatan pengeluaran dari pesan teks staf tanpa foto nota (F13).
 * Memakai skema JSON terstruktur, validasi Zod, serta mekanisme retry & fallback yang sama.
 */
export async function extractTextExpenseWithGemini(
  input: ExtractTextExpenseInput,
): Promise<ExtractionResult<Extraction>> {
  const trimmed = input.text.trim();
  if (!trimmed) {
    throw new Error("Teks pengeluaran kosong.");
  }

  const client = input.client ?? createDefaultClient();
  const { primaryModel, fallbackModel } = resolveModels(input);
  const prompt = input.prompt ?? buildTextExpensePromptV1(trimmed);
  const promptVersion = input.promptVersion ?? PROMPT_VERSION;
  const validate = (raw: unknown) => extractionSchema.parse(raw);

  const deepseekConfig = resolveDeepSeekConfig();
  const deepseekFallbackFn =
    input.deepseekFallbackFn ??
    (deepseekConfig
      ? () =>
          extractTextExpenseWithDeepSeek({
            text: trimmed,
            prompt,
            promptVersion,
            config: deepseekConfig,
          })
      : undefined);

  return executeGeminiWithRetryAndDeepSeekFallback({
    client,
    primaryModel,
    fallbackModel,
    contents: [prompt],
    responseSchema: EXTRACTION_RESPONSE_SCHEMA,
    promptVersion,
    validate,
    retryDelayMs: input.retryDelayMs,
    deepseekFallbackFn,
    failureMessage:
      "Ekstraksi catatan teks gagal setelah mencoba model utama dan model cadangan.",
  });
}

import { buildTextExpensePromptV1 } from "./prompts";
import { extractionSchema, PROMPT_VERSION, type Extraction } from "./schemas";

export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";
export const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_DEEPSEEK_TIMEOUT_MS = 12_000;

export interface DeepSeekConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface DeepSeekExtractMediaInput {
  buffer: Buffer;
  mimeType: string;
  prompt: string;
  promptVersion?: string;
  caption?: string | null;
  config?: DeepSeekConfig;
  fetchFn?: typeof fetch;
}

export interface DeepSeekExtractTextInput {
  text: string;
  prompt: string;
  promptVersion?: string;
  config?: DeepSeekConfig;
  fetchFn?: typeof fetch;
}

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/\s+#.*$/, "").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

export function resolveDeepSeekConfig(
  override?: Partial<DeepSeekConfig>,
): DeepSeekConfig | null {
  const apiKey = override?.apiKey ?? cleanEnvValue(process.env.DEEPSEEK_API_KEY);
  if (!apiKey) return null;

  const model =
    override?.model ??
    cleanEnvValue(process.env.DEEPSEEK_MODEL) ??
    DEFAULT_DEEPSEEK_MODEL;
  const rawBaseUrl =
    override?.baseUrl ??
    cleanEnvValue(process.env.DEEPSEEK_BASE_URL) ??
    DEFAULT_DEEPSEEK_BASE_URL;

  return {
    apiKey,
    model,
    baseUrl: rawBaseUrl.replace(/\/+$/, ""),
  };
}

function parseJsonResponse(text: string | undefined): unknown {
  const trimmed = (text ?? "").trim();
  if (!trimmed) {
    throw new Error("Respons DeepSeek kosong.");
  }

  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const payload = fenceMatch?.[1] ?? trimmed;
  return JSON.parse(payload) as unknown;
}

const JSON_SCHEMA_INSTRUCTION =
  "Kembalikan HANYA objek JSON valid (tanpa teks tambahan) dengan field wajib: " +
  "doc_type ('receipt'|'invoice'|'transfer_proof'|'voice_expense'|'not_a_receipt'), " +
  "vendor_name (string|null), receipt_number (string|null), doc_date ('YYYY-MM-DD'|null), " +
  "items (array of {raw_name, qty, unit, unit_price, amount}), " +
  "subtotal (int|null), discount (int|null), tax_and_fee (int|null), total_amount (int|null), " +
  "payment_method ('cash'|'transfer'|'qris'|'card'|null), " +
  "category_hint ('transport'|'konsumsi'|'akomodasi'|'tiket'|'operasional'|'lainnya'|null), " +
  "cost_center_code (string|null), " +
  "quality ({is_readable, is_handwritten, is_cropped, has_visible_edits}), " +
  "unreadable_fields (string[]), confidence (number 0..1).";

async function callDeepSeekChat(params: {
  config: DeepSeekConfig;
  fetchFn: typeof fetch;
  messages: Array<{ role: "system" | "user"; content: unknown }>;
  timeoutMs?: number;
}): Promise<Extraction> {
  const response = await params.fetchFn(`${params.config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.config.apiKey}`,
    },
    signal: AbortSignal.timeout(params.timeoutMs ?? DEFAULT_DEEPSEEK_TIMEOUT_MS),
    body: JSON.stringify({
      model: params.config.model,
      temperature: 0.1,
      max_tokens: 2048,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: JSON_SCHEMA_INSTRUCTION },
        ...params.messages,
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `DeepSeek API error ${response.status}: ${errText.slice(0, 300) || response.statusText}`,
    );
  }

  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = body.choices?.[0]?.message?.content;
  const parsed = parseJsonResponse(content);
  return extractionSchema.parse(parsed);
}

async function transcribeAudioWithDeepSeek(params: {
  config: DeepSeekConfig;
  fetchFn: typeof fetch;
  buffer: Buffer;
}): Promise<string> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.buffer)], { type: "audio/ogg" });
  form.append("file", blob, "voice-note.ogg");

  const response = await params.fetchFn(`${params.config.baseUrl}/v1/tools/asr`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.config.apiKey}`,
    },
    signal: AbortSignal.timeout(DEFAULT_DEEPSEEK_TIMEOUT_MS),
    body: form,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `DeepSeek ASR error ${response.status}: ${errText.slice(0, 300) || response.statusText}`,
    );
  }

  const body = (await response.json()) as { text?: string };
  const text = (body.text ?? "").trim();
  if (!text) {
    throw new Error("Transkripsi audio DeepSeek kosong.");
  }
  return text;
}

async function uploadPdfToDeepSeek(params: {
  config: DeepSeekConfig;
  fetchFn: typeof fetch;
  buffer: Buffer;
}): Promise<string> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.buffer)], {
    type: "application/pdf",
  });
  form.append("file", blob, "receipt.pdf");
  form.append("purpose", "assistants");

  const response = await params.fetchFn(`${params.config.baseUrl}/v1/files`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.config.apiKey}`,
    },
    signal: AbortSignal.timeout(DEFAULT_DEEPSEEK_TIMEOUT_MS),
    body: form,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `DeepSeek Files API error ${response.status}: ${errText.slice(0, 300) || response.statusText}`,
    );
  }

  const body = (await response.json()) as { id?: string };
  if (!body.id) {
    throw new Error("DeepSeek Files API tidak mengembalikan file_id.");
  }
  return body.id;
}

/**
 * Ekstraksi bukti pengeluaran (gambar, PDF, atau voice note OGG) memakai DeepSeek API.
 */
export async function extractReceiptWithDeepSeek(
  input: DeepSeekExtractMediaInput,
): Promise<{ data: Extraction; model: string; promptVersion: string }> {
  const config = input.config ?? resolveDeepSeekConfig();
  if (!config) {
    throw new Error("DEEPSEEK_API_KEY belum dikonfigurasi.");
  }

  const fetchFn = input.fetchFn ?? fetch;
  const promptVersion = input.promptVersion ?? PROMPT_VERSION;
  const mime = input.mimeType.toLowerCase();

  if (mime.startsWith("audio/")) {
    const transcript = await transcribeAudioWithDeepSeek({
      config,
      fetchFn,
      buffer: input.buffer,
    });
    const combinedText = input.caption
      ? `${transcript}\nCatatan: ${input.caption}`
      : transcript;
    const data = await callDeepSeekChat({
      config,
      fetchFn,
      messages: [
        { role: "user", content: buildTextExpensePromptV1(combinedText) },
      ],
    });
    return { data, model: config.model, promptVersion };
  }

  if (mime === "application/pdf") {
    const fileId = await uploadPdfToDeepSeek({
      config,
      fetchFn,
      buffer: input.buffer,
    });
    const data = await callDeepSeekChat({
      config,
      fetchFn,
      messages: [
        {
          role: "user",
          content: [
            { type: "file", file: { file_id: fileId } },
            { type: "text", text: input.prompt },
          ],
        },
      ],
    });
    return { data, model: config.model, promptVersion };
  }

  const base64Data = input.buffer.toString("base64");
  const data = await callDeepSeekChat({
    config,
    fetchFn,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: `data:${input.mimeType};base64,${base64Data}` },
          },
          { type: "text", text: input.prompt },
        ],
      },
    ],
  });

  return { data, model: config.model, promptVersion };
}

/**
 * Ekstraksi catatan pengeluaran berbasis teks memakai DeepSeek API.
 */
export async function extractTextExpenseWithDeepSeek(
  input: DeepSeekExtractTextInput,
): Promise<{ data: Extraction; model: string; promptVersion: string }> {
  const config = input.config ?? resolveDeepSeekConfig();
  if (!config) {
    throw new Error("DEEPSEEK_API_KEY belum dikonfigurasi.");
  }

  const fetchFn = input.fetchFn ?? fetch;
  const promptVersion = input.promptVersion ?? PROMPT_VERSION;
  const data = await callDeepSeekChat({
    config,
    fetchFn,
    messages: [{ role: "user", content: input.prompt }],
  });

  return { data, model: config.model, promptVersion };
}

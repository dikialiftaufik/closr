import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  ALL_TEMPLATE_FIELD_SET,
  ROW_FIELDS,
  aiHeaderMappingResponseSchema,
  suggestHeaderMappingHeuristic,
  type HeaderMappingItem,
  type TemplateField,
} from "@/domain/reports";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  type GenAIClientLike,
} from "./extract";
import {
  TEMPLATE_MAPPING_PROMPT_VERSION,
  buildTemplateMappingPromptV1,
} from "./prompts";

const TEMPLATE_MAPPING_RESPONSE_SCHEMA: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      header: { type: Type.STRING },
      field: { type: Type.STRING, nullable: true },
    },
    required: ["header", "field"],
  },
};

export interface SuggestTemplateMappingResult {
  columns: HeaderMappingItem[];
  source: "gemini" | "heuristic";
  model: string | null;
  promptVersion: string;
}

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value.replace(/\s+#.*$/, "").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function parseJsonPayload(text: string | undefined): unknown {
  const trimmed = (text ?? "").trim();
  if (!trimmed) {
    throw new Error("Respons Gemini kosong.");
  }
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenceMatch?.[1] ?? trimmed) as unknown;
}

function createClientOrNull(): GenAIClientLike | null {
  const apiKey = cleanEnvValue(process.env.GEMINI_API_KEY);
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

/**
 * Minta AI menyarankan pemetaan header kolom template ke field Closr.
 * Sesuai AI_PIPELINE.md: hanya daftar header dan daftar field yang dikirim ke AI.
 * Jika API key tidak tersedia atau panggilan gagal, fallback ke saran heuristik deterministik.
 */
export async function suggestTemplateMappingWithGemini(
  headers: Array<{ header: string; colIndex: number }>,
  options?: {
    client?: GenAIClientLike;
    primaryModel?: string;
    fallbackModel?: string;
  },
): Promise<SuggestTemplateMappingResult> {
  if (headers.length === 0) {
    return {
      columns: [],
      source: "heuristic",
      model: null,
      promptVersion: TEMPLATE_MAPPING_PROMPT_VERSION,
    };
  }

  const client = options?.client ?? createClientOrNull();
  if (!client) {
    return {
      columns: suggestHeaderMappingHeuristic(headers),
      source: "heuristic",
      model: null,
      promptVersion: TEMPLATE_MAPPING_PROMPT_VERSION,
    };
  }

  const primaryModel =
    options?.primaryModel ??
    cleanEnvValue(process.env.GEMINI_MODEL) ??
    DEFAULT_GEMINI_MODEL;
  const fallbackModel =
    options?.fallbackModel ??
    cleanEnvValue(process.env.GEMINI_FALLBACK_MODEL) ??
    DEFAULT_GEMINI_FALLBACK_MODEL;

  const headerTexts = headers.map((h) => h.header);
  const prompt = buildTemplateMappingPromptV1(headerTexts, ROW_FIELDS);

  const modelsToTry = [primaryModel, fallbackModel];
  for (const model of modelsToTry) {
    try {
      const response = await client.models.generateContent({
        model,
        contents: prompt,
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: TEMPLATE_MAPPING_RESPONSE_SCHEMA,
        },
      });

      const parsed = aiHeaderMappingResponseSchema.parse(
        parseJsonPayload(response.text),
      );

      const suggestionByHeader = new Map<string, TemplateField | null>();
      for (const item of parsed) {
        const normalizedField =
          item.field && ALL_TEMPLATE_FIELD_SET.has(item.field)
            ? (item.field as TemplateField)
            : null;
        suggestionByHeader.set(item.header.trim().toLowerCase(), normalizedField);
      }

      const columns: HeaderMappingItem[] = headers.map(({ header, colIndex }) => ({
        header,
        colIndex,
        field: suggestionByHeader.get(header.trim().toLowerCase()) ?? null,
      }));

      return {
        columns,
        source: "gemini",
        model,
        promptVersion: TEMPLATE_MAPPING_PROMPT_VERSION,
      };
    } catch {
      // Lanjut ke model cadangan atau fallback heuristik
    }
  }

  return {
    columns: suggestHeaderMappingHeuristic(headers),
    source: "heuristic",
    model: null,
    promptVersion: TEMPLATE_MAPPING_PROMPT_VERSION,
  };
}

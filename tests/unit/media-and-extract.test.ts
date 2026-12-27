import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_DEEPSEEK_MODEL,
  extractReceiptWithDeepSeek,
} from "@/ai/deepseek";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  ExtractionFailedError,
  extractReceiptWithGemini,
  type GenAIClientLike,
} from "@/ai/extract";
import { PROMPT_VERSION, type Extraction } from "@/ai/schemas";
import {
  compressReceiptImage,
  computeImagePhash,
  computeSha256,
  hammingDistanceHex,
  MAX_MEDIA_BYTES,
  validateMediaFile,
} from "@/lib/media";

function createSampleExtraction(overrides?: Partial<Extraction>): Extraction {
  return {
    doc_type: "receipt",
    vendor_name: "Warung Made",
    receipt_number: "INV-2026-001",
    doc_date: "2026-12-23",
    items: [
      {
        raw_name: "Nasi Campur",
        qty: 2,
        unit: "porsi",
        unit_price: 35000,
        amount: 70000,
      },
    ],
    subtotal: 70000,
    discount: 0,
    tax_and_fee: 0,
    total_amount: 70000,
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
    confidence: 0.95,
    ...overrides,
  };
}

async function createSamplePngBuffer(): Promise<Buffer> {
  return sharp({
    create: {
      width: 10,
      height: 10,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .png()
    .toBuffer();
}

describe("media validation and image utilities", () => {
  it("validates allowed image mime types, pdf option, and max file size", () => {
    expect(validateMediaFile("image/jpeg", 1024)).toEqual({ ok: true });
    expect(validateMediaFile("image/jpg", 1024)).toEqual({ ok: true });
    expect(validateMediaFile("image/png", MAX_MEDIA_BYTES)).toEqual({ ok: true });
    expect(validateMediaFile("image/webp; charset=utf-8", 500_000)).toEqual({
      ok: true,
    });

    const tooLarge = validateMediaFile("image/jpeg", MAX_MEDIA_BYTES + 1);
    expect(tooLarge.ok).toBe(false);

    const pdfRejected = validateMediaFile("application/pdf", 1024);
    expect(pdfRejected.ok).toBe(false);

    const pdfAllowed = validateMediaFile("application/pdf", 1024, { allowPdf: true });
    expect(pdfAllowed).toEqual({ ok: true });

    const gifRejected = validateMediaFile("image/gif", 1024);
    expect(gifRejected.ok).toBe(false);

    const emptyRejected = validateMediaFile("image/jpeg", 0);
    expect(emptyRejected.ok).toBe(false);
  });

  it("computes sha256, compresses receipt image, computes 16-char phash, and measures hamming distance", async () => {
    const pngBuffer = await createSamplePngBuffer();

    const sha = computeSha256(pngBuffer);
    expect(sha).toMatch(/^[0-9a-f]{64}$/);
    expect(computeSha256(pngBuffer)).toBe(sha);

    const compressed = await compressReceiptImage(pngBuffer);
    expect(compressed.byteLength).toBeGreaterThan(0);
    const meta = await sharp(compressed).metadata();
    expect(meta.format).toBe("jpeg");

    const phash = await computeImagePhash(compressed);
    expect(phash).toMatch(/^[0-9a-f]{16}$/);

    expect(hammingDistanceHex(phash, phash)).toBe(0);
    expect(hammingDistanceHex("0000000000000000", "0000000000000001")).toBe(1);
    expect(hammingDistanceHex("0000000000000000", "ffffffffffffffff")).toBe(64);
    expect(() => hammingDistanceHex("abc", "0000000000000000")).toThrow();
  });
});

describe("extractReceiptWithGemini", () => {
  it("returns parsed extraction with model and promptVersion on happy path", async () => {
    const pngBuffer = await createSamplePngBuffer();
    const expected = createSampleExtraction();

    const generateContent = vi.fn().mockResolvedValueOnce({
      text: JSON.stringify(expected),
    });
    const client: GenAIClientLike = {
      models: { generateContent },
    };

    const result = await extractReceiptWithGemini({
      buffer: pngBuffer,
      mimeType: "image/png",
      caption: "BALI-012",
      client,
    });

    expect(result.data).toEqual(expected);
    expect(result.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(result.promptVersion).toBe(PROMPT_VERSION);
    expect(generateContent).toHaveBeenCalledTimes(1);
  });

  it("retries primary model once when primary returns invalid JSON and succeeds on retry", async () => {
    const pngBuffer = await createSamplePngBuffer();
    const expected = createSampleExtraction();

    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({ text: "{invalid-json" })
      .mockResolvedValueOnce({ text: JSON.stringify(expected) });
    const client: GenAIClientLike = {
      models: { generateContent },
    };

    const result = await extractReceiptWithGemini({
      buffer: pngBuffer,
      mimeType: "image/png",
      client,
      primaryModel: "gemini-primary-test",
      fallbackModel: "gemini-fallback-test",
    });

    expect(result.data).toEqual(expected);
    expect(result.model).toBe("gemini-primary-test");
    expect(result.promptVersion).toBe(PROMPT_VERSION);
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[0]?.[0]?.model).toBe("gemini-primary-test");
    expect(generateContent.mock.calls[1]?.[0]?.model).toBe("gemini-primary-test");
  });

  it("falls back to fallback model when primary throws a quota error (T-14)", async () => {
    const pngBuffer = await createSamplePngBuffer();
    const expected = createSampleExtraction();

    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new Error("429 RESOURCE_EXHAUSTED: quota exceeded"))
      .mockResolvedValueOnce({ text: JSON.stringify(expected) });
    const client: GenAIClientLike = {
      models: { generateContent },
    };

    const result = await extractReceiptWithGemini({
      buffer: pngBuffer,
      mimeType: "image/png",
      client,
      primaryModel: DEFAULT_GEMINI_MODEL,
      fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
    });

    expect(result.data).toEqual(expected);
    expect(result.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[0]?.[0]?.model).toBe(DEFAULT_GEMINI_MODEL);
    expect(generateContent.mock.calls[1]?.[0]?.model).toBe(DEFAULT_GEMINI_FALLBACK_MODEL);
  });

  it("throws ExtractionFailedError with attempts when both primary and fallback fail (T-14)", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "");
    try {
      const pngBuffer = await createSamplePngBuffer();

      const generateContent = vi
        .fn()
        .mockRejectedValueOnce(new Error("429 quota exceeded"))
        .mockRejectedValueOnce(new Error("503 service unavailable"));
      const client: GenAIClientLike = {
        models: { generateContent },
      };

      let caught: unknown;
      try {
        await extractReceiptWithGemini({
          buffer: pngBuffer,
          mimeType: "image/png",
          client,
          primaryModel: "gemini-primary-test",
          fallbackModel: "gemini-fallback-test",
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(ExtractionFailedError);
      if (caught instanceof ExtractionFailedError) {
        expect(caught.attempts).toHaveLength(2);
        expect(caught.attempts[0]).toMatchObject({
          model: "gemini-primary-test",
          phase: "primary",
        });
        expect(caught.attempts[1]).toMatchObject({
          model: "gemini-fallback-test",
          phase: "fallback",
        });
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("retries primary model once on transient 503 error and succeeds", async () => {
    const pngBuffer = await createSamplePngBuffer();
    const expected = createSampleExtraction();

    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new Error("503 UNAVAILABLE: high demand"))
      .mockResolvedValueOnce({ text: JSON.stringify(expected) });
    const client: GenAIClientLike = {
      models: { generateContent },
    };

    const result = await extractReceiptWithGemini({
      buffer: pngBuffer,
      mimeType: "image/png",
      client,
      primaryModel: "gemini-primary-test",
      fallbackModel: "gemini-fallback-test",
      retryDelayMs: 0,
    });

    expect(result.data).toEqual(expected);
    expect(result.model).toBe("gemini-primary-test");
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it("uses DeepSeek fallback when both Gemini primary and fallback fail", async () => {
    const pngBuffer = await createSamplePngBuffer();
    const expected = createSampleExtraction();

    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new Error("429 quota exceeded"))
      .mockRejectedValueOnce(new Error("503 service unavailable"));
    const client: GenAIClientLike = {
      models: { generateContent },
    };

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(expected) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const result = await extractReceiptWithGemini({
      buffer: pngBuffer,
      mimeType: "image/png",
      client,
      primaryModel: "gemini-primary-test",
      fallbackModel: "gemini-fallback-test",
      retryDelayMs: 0,
      deepseekFallbackFn: () =>
        extractReceiptWithDeepSeek({
          buffer: pngBuffer,
          mimeType: "image/png",
          prompt: "Ekstrak nota",
          config: {
            apiKey: "test-key",
            model: DEFAULT_DEEPSEEK_MODEL,
            baseUrl: "https://api.deepseek.com",
          },
          fetchFn: fetchMock,
        }),
    });

    expect(result.data).toEqual(expected);
    expect(result.model).toBe(DEFAULT_DEEPSEEK_MODEL);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("skips primary retry on timeout and immediately uses fallback model with minimal thinking on gemini-3", async () => {
    const pngBuffer = await createSamplePngBuffer();
    const expected = createSampleExtraction();

    const timeoutErr = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce({ text: JSON.stringify(expected) });
    const client: GenAIClientLike = {
      models: { generateContent },
    };

    const result = await extractReceiptWithGemini({
      buffer: pngBuffer,
      mimeType: "image/png",
      client,
      primaryModel: "gemini-3.8-flash",
      fallbackModel: "gemini-3.5-flash-lite",
      attemptTimeoutMs: 5_000,
    });

    expect(result.data).toEqual(expected);
    expect(result.model).toBe("gemini-3.5-flash-lite");
    expect(generateContent).toHaveBeenCalledTimes(2);
    expect(generateContent.mock.calls[0]?.[0]?.config?.thinkingConfig).toEqual({
      thinkingLevel: "MINIMAL",
    });
    expect(generateContent.mock.calls[0]?.[0]?.config?.abortSignal).toBeDefined();
  });
});

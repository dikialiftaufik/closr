import { z } from "zod";

export const PROMPT_VERSION = "v1";

export const extractionItemSchema = z.object({
  raw_name: z.string(),
  qty: z.number().nullable(),
  unit: z.string().nullable(),
  unit_price: z.number().int().nullable(),
  amount: z.number().int().nullable(),
});

export const extractionQualitySchema = z.object({
  is_readable: z.boolean(),
  is_handwritten: z.boolean(),
  is_cropped: z.boolean(),
  has_visible_edits: z.boolean(),
});

export const extractionSchema = z.object({
  doc_type: z.enum([
    "receipt",
    "invoice",
    "transfer_proof",
    "voice_expense",
    "not_a_receipt",
  ]),
  vendor_name: z.string().nullable(),
  receipt_number: z.string().nullable(),
  doc_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  items: z.array(extractionItemSchema),
  subtotal: z.number().int().nullable(),
  discount: z.number().int().nullable(),
  tax_and_fee: z.number().int().nullable(),
  total_amount: z.number().int().nullable(),
  payment_method: z.enum(["cash", "transfer", "qris", "card"]).nullable(),
  category_hint: z
    .enum(["transport", "konsumsi", "akomodasi", "tiket", "operasional", "lainnya"])
    .nullable(),
  cost_center_code: z.string().nullable(),
  quality: extractionQualitySchema,
  unreadable_fields: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});

export type Extraction = z.infer<typeof extractionSchema>;
export type ExtractionItem = z.infer<typeof extractionItemSchema>;

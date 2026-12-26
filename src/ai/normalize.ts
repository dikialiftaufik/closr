import type { Extraction } from "./schemas";

const VENDOR_PREFIX_RE = /^(toko|ud|cv|pt|warung|rm|depot)\s+/i;

export function normalizeVendorName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(VENDOR_PREFIX_RE, "")
    .trim();
}

const UNIT_MAP: Record<string, string> = {
  bks: "bungkus",
  bungkus: "bungkus",
  ltr: "liter",
  l: "liter",
  liter: "liter",
  org: "pax",
  pax: "pax",
  orang: "pax",
  ikat: "ikat",
  pcs: "pcs",
  bh: "pcs",
  buah: "pcs",
  galon: "galon",
  ktk: "kotak",
  kotak: "kotak",
  box: "kotak",
  btl: "botol",
  botol: "botol",
};

export function normalizeUnit(raw: string | null | undefined): string {
  if (!raw) return "pcs";
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9]/g, "").trim();
  if (!cleaned) return "pcs";
  return UNIT_MAP[cleaned] ?? raw.toLowerCase().trim();
}

export function normalizeItemName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function mapPaymentMethod(
  method: Extraction["payment_method"],
): "cash" | "transfer" | "card" | "ewallet" | "other" | null {
  if (!method) return null;
  if (method === "qris") return "ewallet";
  return method;
}

const JAKARTA_TIMEZONE = "Asia/Jakarta";

const idrFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: JAKARTA_TIMEZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: JAKARTA_TIMEZONE,
});

/**
 * Format integer rupiah sesuai DESIGN.md: `Rp1.250.000` (tanpa spasi setelah Rp).
 */
export function formatRupiah(amount: number): string {
  const isNegative = amount < 0;
  const formatted = idrFormatter.format(Math.abs(Math.trunc(amount)));
  return isNegative ? `-Rp${formatted}` : `Rp${formatted}`;
}

/**
 * Format angka bulat rupiah untuk input teks dengan pemisah ribuan titik: `1.450.000`.
 */
export function formatRupiahDigits(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return "";
  return idrFormatter.format(Math.max(0, Math.trunc(amount)));
}

/**
 * Ambil bilangan bulat rupiah dari teks input (mengabaikan titik, spasi, dan simbol Rp).
 */
export function parseRupiahInput(raw: string): number | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) return null;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

/**
 * Format tanggal ke `23 Des 2026` pada zona waktu Asia/Jakarta.
 */
export function formatDateId(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return dateFormatter.format(date);
}

/**
 * Format waktu lengkap ke `23 Des 2026, 14.30 WIB` pada zona waktu Asia/Jakarta.
 */
export function formatDateTimeId(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${dateTimeFormatter.format(date)} WIB`;
}

/**
 * Samarkan nomor telepon sebelum ditulis ke log (UU No. 27 Tahun 2022).
 */
export function maskPhone(phone: string): string {
  const cleaned = phone.trim();
  if (cleaned.length <= 6) {
    return "****";
  }
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-4)}`;
}

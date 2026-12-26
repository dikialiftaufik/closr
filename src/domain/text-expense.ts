import {
  extractCostCenterCodeCandidate,
  parseClarificationDate,
} from "./clarification";

export interface ParsedTextExpenseCommand {
  isExplicitCommand: boolean;
  payload: string;
}

const EXPLICIT_EXPENSE_COMMAND_PATTERN =
  /^\/(voice|catat)(?:@[a-z0-9_]+)?(?:\s+([\s\S]+))?$/i;

const CURRENCY_PREFIX_PATTERN = /\brp\.?\s*\d/i;
const SUFFIXED_AMOUNT_PATTERN =
  /\b\d+(?:[.,]\d+)?\s*(?:ribu|rb|k|juta|jt)\b/i;
const FORMATTED_THOUSANDS_PATTERN = /\b\d{1,3}(?:\.\d{3})+\b/;
const PLAIN_RUPIAH_PATTERN = /\b[1-9]\d{3,}\b/;
const WORD_PATTERN = /[a-zA-Z]{2,}/;

/**
 * Mengenali perintah eksplisit pencatatan teks (`/voice <catatan>` atau `/catat <catatan>`).
 */
export function parseTextExpenseCommand(text: string): ParsedTextExpenseCommand {
  const trimmed = text.trim();
  const match = EXPLICIT_EXPENSE_COMMAND_PATTERN.exec(trimmed);
  if (!match) {
    return { isExplicitCommand: false, payload: trimmed };
  }
  return {
    isExplicitCommand: true,
    payload: (match[2] ?? "").trim(),
  };
}

/**
 * Menentukan apakah pesan teks bebas dari staf merupakan catatan pengeluaran (F13)
 * dan bukan sapaan singkat, perintah slash lain, tanggal klarifikasi, atau kode trip saja.
 */
export function looksLikeTextExpense(rawText: string): boolean {
  const trimmed = rawText.trim();
  if (!trimmed) return false;

  const cmd = parseTextExpenseCommand(trimmed);
  if (cmd.isExplicitCommand) {
    return cmd.payload.length > 0;
  }

  // Abaikan perintah slash lainnya (/start, /help, /trip, /status, dll.)
  if (trimmed.startsWith("/")) {
    return false;
  }

  // Abaikan jika pesan hanya berupa tanggal klarifikasi atau kode trip/vila saja
  if (parseClarificationDate(trimmed) !== null) {
    return false;
  }
  const ccCandidate = extractCostCenterCodeCandidate(trimmed);
  if (ccCandidate && ccCandidate.toLowerCase() === trimmed.toLowerCase()) {
    return false;
  }

  // Harus punya kata deskriptif agar angka acak (mis. kode OTP / nomor HP) tidak dianggap nota
  if (!WORD_PATTERN.test(trimmed)) {
    return false;
  }

  if (
    CURRENCY_PREFIX_PATTERN.test(trimmed) ||
    SUFFIXED_AMOUNT_PATTERN.test(trimmed) ||
    FORMATTED_THOUSANDS_PATTERN.test(trimmed)
  ) {
    return true;
  }

  // Hapus tanggal ISO/DMY dan kode trip sebelum mengecek angka nominal polos >= 1000
  const withoutDatesAndCodes = trimmed
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, " ")
    .replace(/\b[A-Z]{2,}(?:-[A-Z0-9]+)+\b/gi, " ");

  return PLAIN_RUPIAH_PATTERN.test(withoutDatesAndCodes);
}

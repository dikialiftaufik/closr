/**
 * Utilitas murni untuk mem-parsing balasan klarifikasi staf (F3):
 * - Tanggal nota Indonesia: "23/12", "23-12", "23/12/2026", "2026-12-23"
 * - Kode trip/vila: "BALI-012", "VILLA-01", dll.
 */

export function parseClarificationDate(
  text: string,
  referenceDate: Date = new Date(),
): string | null {
  const trimmed = text.trim();

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return toValidIsoDate(year, month, day);
  }

  const idMatch = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/.exec(trimmed);
  if (idMatch) {
    const day = Number(idMatch[1]);
    const month = Number(idMatch[2]);
    let year = referenceDate.getUTCFullYear();
    if (idMatch[3]) {
      const rawYear = Number(idMatch[3]);
      year = rawYear < 100 ? 2000 + rawYear : rawYear;
    }
    return toValidIsoDate(year, month, day);
  }

  return null;
}

function toValidIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

export function extractCostCenterCodeCandidate(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // Cocokkan kode alfanumerik dengan tanda hubung seperti BALI-012 atau VILLA_A
  const match = /\b([A-Za-z]{2,12}[-_][A-Za-z0-9]{1,12}|[A-Za-z0-9]{2,12}-\d{1,6})\b/.exec(
    trimmed,
  );
  if (match && match[1]) {
    return match[1].toUpperCase();
  }
  // Jika seluruh balasan adalah satu token kode singkat (mis. "BALI012")
  if (/^[A-Za-z0-9_-]{2,20}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return null;
}

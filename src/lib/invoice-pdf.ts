import { formatDateId, formatRupiah } from "@/lib/format";
import { INVOICE_STATUS_LABELS, INVOICE_TYPE_LABELS } from "@/lib/labels";

export interface InvoicePdfInput {
  invoiceId: string;
  companyName: string;
  clientName: string;
  costCenterCode: string;
  costCenterName: string;
  type: "dp" | "settlement" | "addon";
  status: "approved" | "sent";
  amount: number;
  issuedDate: string; // YYYY-MM-DD
  notes?: string | null;
}

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN_X = 48;
const RIGHT_X = PAGE_WIDTH - MARGIN_X;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const FOOTER_TOP_Y = 74;

type PdfFont = "F1" | "F2";
type RgbColor = readonly [number, number, number];

const NAVY: RgbColor = [0.114, 0.306, 0.537];
const WHITE: RgbColor = [1, 1, 1];
const HEADER_SUBTITLE: RgbColor = [0.85, 0.9, 0.97];
const TEXT_DARK: RgbColor = [0.09, 0.12, 0.18];
const TEXT_BODY: RgbColor = [0.22, 0.27, 0.35];
const TEXT_MUTED: RgbColor = [0.38, 0.45, 0.55];
const BORDER_LIGHT: RgbColor = [0.86, 0.89, 0.94];
const TABLE_HEADER_BG: RgbColor = [0.94, 0.96, 0.99];
const TOTAL_BG: RgbColor = [0.92, 0.95, 0.99];
const NOTES_BG: RgbColor = [0.97, 0.98, 0.99];

function sanitizeFilenameSegment(value: string, fallback: string): string {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
}

export function buildInvoicePdfFilename(input: {
  invoiceId: string;
  costCenterCode: string;
  issuedDate: string;
}): string {
  const code = sanitizeFilenameSegment(input.costCenterCode, "umum");
  const datePart = sanitizeFilenameSegment(
    input.issuedDate.trim().slice(0, 10),
    "tanggal",
  );
  const idPart =
    input.invoiceId
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 8) || "invoice";

  return `invoice-${code}-${datePart}-${idPart}.pdf`;
}

function normalizePdfText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, " ")
    .replace(/[\x00-\x1F\x7F]/g, " ")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfLiteral(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function estimateCharWidth(char: string, bold: boolean): number {
  if (char === " " || char === "." || char === "," || char === ":" || char === ";") {
    return 0.278;
  }
  if (char === "i" || char === "l" || char === "!" || char === "'" || char === "|") {
    return 0.278;
  }
  if (
    char === "I" ||
    char === "j" ||
    char === "t" ||
    char === "f" ||
    char === "r" ||
    char === "(" ||
    char === ")" ||
    char === "[" ||
    char === "]" ||
    char === "-" ||
    char === "/"
  ) {
    return 0.333;
  }
  if (char >= "0" && char <= "9") {
    return 0.556;
  }
  if (char === "W" || char === "M" || char === "m") {
    return bold ? 0.92 : 0.889;
  }
  if (char === "w") {
    return 0.722;
  }
  if (char >= "A" && char <= "Z") {
    return bold ? 0.722 : 0.68;
  }
  return bold ? 0.556 : 0.52;
}

function estimateTextWidth(text: string, fontSize: number, bold: boolean): number {
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    units += estimateCharWidth(text[i] ?? " ", bold);
  }
  return units * fontSize;
}

function wrapText(
  rawText: string,
  maxWidth: number,
  fontSize: number,
  bold: boolean,
  maxLines = 12,
): string[] {
  const paragraphs = rawText.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const clean = normalizePdfText(paragraph);
    if (!clean) {
      continue;
    }

    const words = clean.split(" ");
    let currentLine = "";

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (estimateTextWidth(candidate, fontSize, bold) <= maxWidth) {
        currentLine = candidate;
        continue;
      }

      if (currentLine) {
        lines.push(currentLine);
        if (lines.length >= maxLines) {
          return lines;
        }
        currentLine = "";
      }

      if (estimateTextWidth(word, fontSize, bold) <= maxWidth) {
        currentLine = word;
      } else {
        let chunk = "";
        for (const ch of word) {
          if (estimateTextWidth(chunk + ch, fontSize, bold) > maxWidth && chunk) {
            lines.push(chunk);
            if (lines.length >= maxLines) {
              return lines;
            }
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        currentLine = chunk;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
      if (lines.length >= maxLines) {
        return lines;
      }
    }
  }

  return lines;
}

function safeFormatDateId(issuedDate: string): string {
  const parsed = new Date(issuedDate);
  if (Number.isNaN(parsed.getTime())) {
    return normalizePdfText(issuedDate) || "-";
  }
  return formatDateId(parsed);
}

class PdfStreamBuilder {
  private readonly commands: string[] = [];

  fillRect(x: number, y: number, w: number, h: number, color: RgbColor): void {
    this.commands.push(
      `${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} rg`,
      `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`,
    );
  }

  strokeLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: RgbColor,
    lineWidth = 0.75,
  ): void {
    this.commands.push(
      `${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} RG`,
      `${lineWidth.toFixed(2)} w`,
      `${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`,
    );
  }

  drawText(
    rawText: string,
    x: number,
    y: number,
    options: {
      font: PdfFont;
      size: number;
      color: RgbColor;
      align?: "left" | "right";
    },
  ): void {
    const clean = normalizePdfText(rawText);
    if (!clean) {
      return;
    }

    const bold = options.font === "F2";
    const textWidth = estimateTextWidth(clean, options.size, bold);
    const drawX = options.align === "right" ? x - textWidth : x;
    const escaped = escapePdfLiteral(clean);

    this.commands.push(
      "BT",
      `/${options.font} ${options.size} Tf`,
      `${options.color[0].toFixed(3)} ${options.color[1].toFixed(3)} ${options.color[2].toFixed(3)} rg`,
      `1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm`,
      `(${escaped}) Tj`,
      "ET",
    );
  }

  toString(): string {
    return this.commands.join("\n");
  }
}

export function generateInvoicePdfBuffer(input: InvoicePdfInput): Buffer {
  const stream = new PdfStreamBuilder();

  const typeLabel = INVOICE_TYPE_LABELS[input.type];
  const statusLabel = INVOICE_STATUS_LABELS[input.status];
  const formattedAmount = formatRupiah(input.amount);
  const formattedDate = safeFormatDateId(input.issuedDate);

  // 1. Top navy accent header
  const headerHeight = 108;
  const headerY = PAGE_HEIGHT - headerHeight;
  stream.fillRect(0, headerY, PAGE_WIDTH, headerHeight, NAVY);

  const companyLines = wrapText(input.companyName, 330, 17, true, 2);
  let companyY = 796;
  for (const line of companyLines) {
    stream.drawText(line, MARGIN_X, companyY, {
      font: "F2",
      size: 17,
      color: WHITE,
    });
    companyY -= 20;
  }
  stream.drawText("Dokumen Penagihan Resmi", MARGIN_X, Math.min(companyY, 774), {
    font: "F1",
    size: 9.5,
    color: HEADER_SUBTITLE,
  });

  stream.drawText("INVOICE", RIGHT_X, 794, {
    font: "F2",
    size: 24,
    color: WHITE,
    align: "right",
  });
  stream.drawText(`Status: ${statusLabel}`, RIGHT_X, 770, {
    font: "F2",
    size: 10,
    color: HEADER_SUBTITLE,
    align: "right",
  });

  // 2. Bill-to (left) & Invoice metadata (right)
  let leftY = 702;
  stream.drawText("DITAGIHKAN KEPADA", MARGIN_X, leftY, {
    font: "F2",
    size: 8.5,
    color: TEXT_MUTED,
  });
  leftY -= 18;

  const clientLines = wrapText(input.clientName, 245, 13, true, 3);
  for (const line of clientLines) {
    stream.drawText(line, MARGIN_X, leftY, {
      font: "F2",
      size: 13,
      color: TEXT_DARK,
    });
    leftY -= 17;
  }

  leftY -= 8;
  stream.drawText("TRIP / VILA", MARGIN_X, leftY, {
    font: "F2",
    size: 8.5,
    color: TEXT_MUTED,
  });
  leftY -= 15;

  const costCenterDisplay = `${input.costCenterCode} - ${input.costCenterName}`;
  const costCenterLines = wrapText(costCenterDisplay, 245, 10, false, 3);
  for (const line of costCenterLines) {
    stream.drawText(line, MARGIN_X, leftY, {
      font: "F1",
      size: 10,
      color: TEXT_BODY,
    });
    leftY -= 14;
  }

  let rightY = 702;
  const metaX = 326;
  const metaWidth = RIGHT_X - metaX;
  stream.drawText("DETAIL INVOICE", metaX, rightY, {
    font: "F2",
    size: 8.5,
    color: TEXT_MUTED,
  });
  rightY -= 16;

  const metaEntries: Array<{ label: string; value: string; size?: number }> = [
    { label: "Nomor Invoice", value: input.invoiceId, size: 9 },
    { label: "Tanggal Terbit", value: formattedDate, size: 9.5 },
    { label: "Status", value: statusLabel, size: 9.5 },
    { label: "Kode Trip / Vila", value: input.costCenterCode, size: 9.5 },
  ];

  for (const entry of metaEntries) {
    stream.drawText(entry.label, metaX, rightY, {
      font: "F1",
      size: 8.5,
      color: TEXT_MUTED,
    });
    rightY -= 12;

    const valueLines = wrapText(
      entry.value,
      metaWidth,
      entry.size ?? 9.5,
      true,
      2,
    );
    for (const line of valueLines) {
      stream.drawText(line, metaX, rightY, {
        font: "F2",
        size: entry.size ?? 9.5,
        color: TEXT_DARK,
      });
      rightY -= 13;
    }
    rightY -= 5;
  }

  const metaBottomY = Math.min(leftY, rightY) - 10;
  stream.strokeLine(MARGIN_X, metaBottomY, RIGHT_X, metaBottomY, BORDER_LIGHT);

  // 3. Summary line-item table
  const tableTopY = metaBottomY - 22;
  const tableHeaderHeight = 26;
  stream.fillRect(
    MARGIN_X,
    tableTopY - tableHeaderHeight,
    CONTENT_WIDTH,
    tableHeaderHeight,
    TABLE_HEADER_BG,
  );
  stream.strokeLine(
    MARGIN_X,
    tableTopY,
    RIGHT_X,
    tableTopY,
    BORDER_LIGHT,
  );
  stream.strokeLine(
    MARGIN_X,
    tableTopY - tableHeaderHeight,
    RIGHT_X,
    tableTopY - tableHeaderHeight,
    BORDER_LIGHT,
  );

  const colDescX = MARGIN_X + 12;
  const colTypeX = 312;
  const colAmountRightX = RIGHT_X - 12;
  const headerTextY = tableTopY - 17;

  stream.drawText("DESKRIPSI", colDescX, headerTextY, {
    font: "F2",
    size: 8.5,
    color: TEXT_MUTED,
  });
  stream.drawText("JENIS TAGIHAN", colTypeX, headerTextY, {
    font: "F2",
    size: 8.5,
    color: TEXT_MUTED,
  });
  stream.drawText("JUMLAH", colAmountRightX, headerTextY, {
    font: "F2",
    size: 8.5,
    color: TEXT_MUTED,
    align: "right",
  });

  const descriptionText = `Tagihan ${typeLabel} untuk ${input.costCenterCode} (${input.costCenterName})`;
  const descLines = wrapText(descriptionText, 236, 10, false, 4);
  const rowStartY = tableTopY - tableHeaderHeight - 20;
  let descY = rowStartY;

  for (const line of descLines) {
    stream.drawText(line, colDescX, descY, {
      font: "F1",
      size: 10,
      color: TEXT_DARK,
    });
    descY -= 14;
  }

  stream.drawText(typeLabel, colTypeX, rowStartY, {
    font: "F1",
    size: 10,
    color: TEXT_BODY,
  });
  stream.drawText(formattedAmount, colAmountRightX, rowStartY, {
    font: "F2",
    size: 10,
    color: TEXT_DARK,
    align: "right",
  });

  const rowBottomY = Math.min(descY, rowStartY - 14) - 8;
  stream.strokeLine(MARGIN_X, rowBottomY, RIGHT_X, rowBottomY, BORDER_LIGHT);

  // 4. Highlighted Total Tagihan row
  const totalHeight = 38;
  const totalBottomY = rowBottomY - 16 - totalHeight;
  stream.fillRect(MARGIN_X, totalBottomY, CONTENT_WIDTH, totalHeight, TOTAL_BG);
  stream.fillRect(MARGIN_X, totalBottomY, 4, totalHeight, NAVY);
  stream.strokeLine(
    MARGIN_X,
    totalBottomY,
    RIGHT_X,
    totalBottomY,
    BORDER_LIGHT,
  );
  stream.strokeLine(
    MARGIN_X,
    totalBottomY + totalHeight,
    RIGHT_X,
    totalBottomY + totalHeight,
    BORDER_LIGHT,
  );

  const totalTextY = totalBottomY + 14;
  stream.drawText("Total Tagihan", MARGIN_X + 16, totalTextY, {
    font: "F2",
    size: 11,
    color: TEXT_DARK,
  });
  stream.drawText(formattedAmount, colAmountRightX, totalTextY - 1, {
    font: "F2",
    size: 14,
    color: NAVY,
    align: "right",
  });

  // 5. Optional Catatan section
  const cleanNotes = input.notes ? normalizePdfText(input.notes) : "";
  if (cleanNotes && input.notes) {
    const maxNoteHeight = totalBottomY - 20 - (FOOTER_TOP_Y + 16);
    const maxNoteLines = Math.max(1, Math.floor((maxNoteHeight - 28) / 14));
    const noteLines = wrapText(
      input.notes,
      CONTENT_WIDTH - 24,
      9.5,
      false,
      Math.min(10, maxNoteLines),
    );

    if (noteLines.length > 0) {
      const notesBoxHeight = 28 + noteLines.length * 14;
      const notesBoxTopY = totalBottomY - 20;
      const notesBoxBottomY = notesBoxTopY - notesBoxHeight;

      if (notesBoxBottomY > FOOTER_TOP_Y + 8) {
        stream.fillRect(
          MARGIN_X,
          notesBoxBottomY,
          CONTENT_WIDTH,
          notesBoxHeight,
          NOTES_BG,
        );
        stream.strokeLine(
          MARGIN_X,
          notesBoxTopY,
          RIGHT_X,
          notesBoxTopY,
          BORDER_LIGHT,
        );
        stream.strokeLine(
          MARGIN_X,
          notesBoxBottomY,
          RIGHT_X,
          notesBoxBottomY,
          BORDER_LIGHT,
        );

        stream.drawText("CATATAN", MARGIN_X + 12, notesBoxTopY - 16, {
          font: "F2",
          size: 8.5,
          color: TEXT_MUTED,
        });

        let noteY = notesBoxTopY - 32;
        for (const line of noteLines) {
          stream.drawText(line, MARGIN_X + 12, noteY, {
            font: "F1",
            size: 9.5,
            color: TEXT_BODY,
          });
          noteY -= 14;
        }
      }
    }
  }

  // 6. Footer
  stream.strokeLine(MARGIN_X, FOOTER_TOP_Y, RIGHT_X, FOOTER_TOP_Y, BORDER_LIGHT);
  stream.drawText(
    "Dokumen ini diterbitkan secara resmi melalui Closr setelah disetujui.",
    MARGIN_X,
    54,
    {
      font: "F1",
      size: 8.5,
      color: TEXT_MUTED,
    },
  );

  const contentStream = stream.toString();
  const contentByteLength = Buffer.byteLength(contentStream, "latin1");

  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${contentByteLength} >>\nstream\n${contentStream}\nendstream`,
  ];

  const parts: string[] = [];
  const offsets: number[] = [];
  let currentByteOffset = 0;

  const pushChunk = (chunk: string) => {
    parts.push(chunk);
    currentByteOffset += Buffer.byteLength(chunk, "latin1");
  };

  pushChunk("%PDF-1.4\n");

  for (const [index, body] of objects.entries()) {
    offsets.push(currentByteOffset);
    pushChunk(`${index + 1} 0 obj\n${body}\nendobj\n`);
  }

  const xrefOffset = currentByteOffset;
  pushChunk(`xref\n0 ${objects.length + 1}\n`);
  pushChunk("0000000000 65535 f \n");
  for (const offset of offsets) {
    pushChunk(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }

  pushChunk(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return Buffer.from(parts.join(""), "latin1");
}

import { describe, expect, it } from "vitest";
import {
  buildInvoicePdfFilename,
  generateInvoicePdfBuffer,
  type InvoicePdfInput,
} from "@/lib/invoice-pdf";

const BASE_INPUT: InvoicePdfInput = {
  invoiceId: "abcd1234-5678-90ef-1234-567890abcdef",
  companyName: "PT Nusa Indah Wisata",
  clientName: "Budi Santoso",
  costCenterCode: "BALI-012",
  costCenterName: "Trip Ubud Retreat 3D2N",
  type: "dp",
  status: "approved",
  amount: 1250000,
  issuedDate: "2026-12-23",
  notes: "Pembayaran tahap pertama sesuai penawaran.",
};

describe("invoice-pdf", () => {
  it("generates a valid PDF 1.4 document with exact xref offsets and trailer", () => {
    const buffer = generateInvoicePdfBuffer(BASE_INPUT);
    const pdf = buffer.toString("latin1");

    expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdf).toContain("/MediaBox [0 0 595 842]");
    expect(pdf).toContain("/BaseFont /Helvetica");
    expect(pdf).toContain("/BaseFont /Helvetica-Bold");
    expect(pdf).toContain("xref\n");
    expect(pdf).toContain("trailer\n");
    expect(pdf).toContain("startxref\n");
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);

    const startxrefMatch = pdf.match(/startxref\n(\d+)\n%%EOF/);
    expect(startxrefMatch).not.toBeNull();

    const xrefOffset = Number(startxrefMatch?.[1]);
    expect(buffer.toString("latin1", xrefOffset, xrefOffset + 4)).toBe("xref");

    const xrefSection = pdf.slice(xrefOffset);
    const entryMatches = [...xrefSection.matchAll(/^(\d{10}) (\d{5}) ([fn]) \n/gm)];
    expect(entryMatches.length).toBe(7);
    expect(entryMatches[0]?.[3]).toBe("f");

    for (let objId = 1; objId <= 6; objId += 1) {
      const entry = entryMatches[objId];
      expect(entry?.[3]).toBe("n");
      const offset = Number(entry?.[1]);
      const prefix = `${objId} 0 obj\n`;
      expect(buffer.toString("latin1", offset, offset + prefix.length)).toBe(prefix);
    }

    const streamMatch = pdf.match(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/);
    expect(streamMatch).not.toBeNull();
    const declaredLength = Number(streamMatch?.[1]);
    const streamBody = streamMatch?.[2] ?? "";
    expect(Buffer.byteLength(streamBody, "latin1")).toBe(declaredLength);
  });

  it("includes company name, client name, cost center code, formatted Rupiah amount, and notes", () => {
    const buffer = generateInvoicePdfBuffer(BASE_INPUT);
    const pdf = buffer.toString("latin1");

    expect(pdf).toContain("(PT Nusa Indah Wisata)");
    expect(pdf).toContain("(Budi Santoso)");
    expect(pdf).toContain("BALI-012");
    expect(pdf).toContain("(Rp1.250.000)");
    expect(pdf).toContain("(Pembayaran tahap pertama sesuai penawaran.)");
    expect(pdf).toContain("23 Des 2026");
    expect(pdf).toContain("DP \\(Uang Muka\\)");
    expect(pdf).toContain(
      "(Dokumen ini diterbitkan secara resmi melalui Closr setelah disetujui.)",
    );
  });

  it("omits Catatan section when notes are null or whitespace", () => {
    const buffer = generateInvoicePdfBuffer({
      ...BASE_INPUT,
      status: "sent",
      type: "settlement",
      notes: "   ",
    });
    const pdf = buffer.toString("latin1");

    expect(pdf).not.toContain("(CATATAN)");
    expect(pdf).toContain("(Pelunasan)");
    expect(pdf).toContain("(Status: Terkirim)");
  });

  it("escapes parentheses and backslashes and normalizes non-Latin1 characters without corrupting PDF syntax", () => {
    const buffer = generateInvoicePdfBuffer({
      ...BASE_INPUT,
      companyName: "Café & Resort — Bali",
      clientName: "PT (Surya) \\ Abadi",
      notes: "Catatan (khusus) path C:\\nota\\2026 – “VIP”",
    });
    const pdf = buffer.toString("latin1");

    expect(pdf).toContain("(Cafe & Resort - Bali)");
    expect(pdf).toContain("(PT \\(Surya\\) \\\\ Abadi)");
    expect(pdf).toContain('(Catatan \\(khusus\\) path C:\\\\nota\\\\2026 - "VIP")');

    // Verify every Tj literal string has balanced unescaped parentheses
    const streamMatch = pdf.match(/stream\n([\s\S]*?)\nendstream/);
    const streamBody = streamMatch?.[1] ?? "";
    const tjLines = streamBody
      .split("\n")
      .filter((line) => line.endsWith(") Tj"));

    expect(tjLines.length).toBeGreaterThan(0);
    for (const line of tjLines) {
      expect(line.startsWith("(")).toBe(true);
      const inner = line.slice(1, -4);
      const unescapedParens = inner.replace(/\\\\|\\[()]/g, "");
      expect(unescapedParens).not.toContain("(");
      expect(unescapedParens).not.toContain(")");
    }
  });

  it("sanitizes filenames in buildInvoicePdfFilename", () => {
    expect(
      buildInvoicePdfFilename({
        invoiceId: "abcd1234-5678-90ef-1234-567890abcdef",
        costCenterCode: "BALI-012",
        issuedDate: "2026-12-23",
      }),
    ).toBe("invoice-bali-012-2026-12-23-abcd1234.pdf");

    expect(
      buildInvoicePdfFilename({
        invoiceId: "INV/2026/0099-XY",
        costCenterCode: "  Vila Nusa #2 / VIP! ",
        issuedDate: "2026/12/25",
      }),
    ).toBe("invoice-vila-nusa-2-vip-2026-12-25-inv20260.pdf");
  });
});

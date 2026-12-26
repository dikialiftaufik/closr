import { describe, expect, it } from "vitest";
import {
  assertPeriodOpen,
  buildPeriodClosingChecklist,
  canClosePeriod,
  canDownloadInvoicePdf,
  collectAvailablePeriodMonths,
  extractJakartaPeriodMonth,
  extractPeriodMonth,
  formatPeriodMonthLabel,
  isValidPeriodMonth,
} from "@/domain/periods";
import {
  looksLikeTextExpense,
  parseTextExpenseCommand,
} from "@/domain/text-expense";

describe("M6 Pure Domain — Tutup Periode (F15) & PDF Invoice (F14)", () => {
  it("validates period months and extracts YYYY-MM correctly", () => {
    expect(isValidPeriodMonth("2026-12")).toBe(true);
    expect(isValidPeriodMonth("2026-01")).toBe(true);
    expect(isValidPeriodMonth("2026-13")).toBe(false);
    expect(isValidPeriodMonth("2026-00")).toBe(false);
    expect(isValidPeriodMonth("26-12")).toBe(false);

    expect(extractPeriodMonth("2026-12-23")).toBe("2026-12");
    expect(extractPeriodMonth(null)).toBeNull();
    expect(extractPeriodMonth("23-12-2026")).toBeNull();

    // 2026-11-30T18:00:00Z = 2026-12-01 01:00 Asia/Jakarta -> 2026-12
    expect(extractJakartaPeriodMonth("2026-11-30T18:00:00.000Z")).toBe(
      "2026-12",
    );
    expect(formatPeriodMonthLabel("2026-11")).toBe("November 2026");
  });

  it("F14: allows PDF download only for approved or sent invoices, blocks draft", () => {
    expect(canDownloadInvoicePdf("draft").allowed).toBe(false);
    expect(canDownloadInvoicePdf("approved").allowed).toBe(true);
    expect(canDownloadInvoicePdf("sent").allowed).toBe(true);
  });

  it("F15: blocks mutations when target month is in closedMonths", () => {
    const closed = new Set(["2026-10", "2026-11"]);
    const locked = assertPeriodOpen("2026-11", closed);
    expect(locked.allowed).toBe(false);
    if (!locked.allowed) {
      expect(locked.error).toContain("November 2026");
    }

    expect(assertPeriodOpen("2026-12", closed).allowed).toBe(true);
    expect(assertPeriodOpen(null, closed).allowed).toBe(true);
  });

  it("F15: scopes closing checklist to target month and enforces Owner + clean checklist", () => {
    const cleanChecklistNov = buildPeriodClosingChecklist({
      month: "2026-11",
      receipts: [
        {
          id: "r-nov",
          status: "approved",
          totalAmount: 500000,
          vendorName: "Resto Sasak",
          paymentMethod: "cash",
          docDate: "2026-11-11",
          createdAt: "2026-11-11T05:00:00Z",
        },
        {
          id: "r-dec-hanging",
          status: "needs_review",
          totalAmount: 1450000,
          vendorName: "Toko Sari Rasa",
          paymentMethod: "transfer",
          docDate: "2026-12-23",
          createdAt: "2026-12-23T05:00:00Z",
        },
      ],
      bankTransactions: [
        {
          id: "b-dec-unmatched",
          txnDate: "2026-12-24",
          description: "Biaya belum cocok",
          debit: 250000,
          credit: 0,
        },
      ],
      invoices: [
        {
          id: "i-nov",
          clientName: "Keluarga Hendra",
          amount: 4500000,
          status: "approved",
          issuedDate: "2026-11-10",
        },
        {
          id: "i-dec-draft",
          clientName: "Keluarga Andi",
          amount: 7000000,
          status: "draft",
          issuedDate: "2026-12-22",
        },
      ],
      matches: [],
    });

    expect(cleanChecklistNov.isReadyToClose).toBe(true);

    // Finance ditolak menutup periode
    const financeAttempt = canClosePeriod({
      actorRole: "finance",
      month: "2026-11",
      currentStatus: "open",
      checklist: cleanChecklistNov,
    });
    expect(financeAttempt.allowed).toBe(false);

    // Owner diizinkan saat daftar periksa bersih
    const ownerAttempt = canClosePeriod({
      actorRole: "owner",
      month: "2026-11",
      currentStatus: "open",
      checklist: cleanChecklistNov,
    });
    expect(ownerAttempt.allowed).toBe(true);

    // Tidak bisa menutup ulang periode yang sudah tertutup
    const alreadyClosed = canClosePeriod({
      actorRole: "owner",
      month: "2026-11",
      currentStatus: "closed",
      checklist: cleanChecklistNov,
    });
    expect(alreadyClosed.allowed).toBe(false);

    // Desember tidak bersih -> Owner tidak bisa menutup
    const dirtyChecklistDec = buildPeriodClosingChecklist({
      month: "2026-12",
      receipts: [
        {
          id: "r-dec-hanging",
          status: "needs_review",
          totalAmount: 1450000,
          vendorName: "Toko Sari Rasa",
          paymentMethod: "transfer",
          docDate: "2026-12-23",
          createdAt: "2026-12-23T05:00:00Z",
        },
      ],
      bankTransactions: [],
      invoices: [],
      matches: [],
    });
    expect(dirtyChecklistDec.isReadyToClose).toBe(false);
    const dirtyAttempt = canClosePeriod({
      actorRole: "owner",
      month: "2026-12",
      currentStatus: "open",
      checklist: dirtyChecklistDec,
    });
    expect(dirtyAttempt.allowed).toBe(false);
  });

  it("collects unique sorted available period months descending", () => {
    const months = collectAvailablePeriodMonths({
      receipts: [{ docDate: "2026-11-11", createdAt: "2026-11-11T05:00:00Z" }],
      bankTransactions: [{ txnDate: "2026-12-23" }],
      invoices: [{ issuedDate: "2026-10-15" }],
      periods: [{ month: "2026-10" }],
      fallbackMonth: "2026-12",
    });
    expect(months).toEqual(["2026-12", "2026-11", "2026-10"]);
  });
});

describe("M6 Pure Domain — Deteksi Catatan Pengeluaran Teks (F13)", () => {
  it("parses explicit /voice and /catat commands", () => {
    expect(parseTextExpenseCommand("/voice Beli parkir 25rb BALI-012")).toEqual({
      isExplicitCommand: true,
      payload: "Beli parkir 25rb BALI-012",
    });
    expect(parseTextExpenseCommand("/catat@closr_bot Bensin 150.000")).toEqual({
      isExplicitCommand: true,
      payload: "Bensin 150.000",
    });
    expect(parseTextExpenseCommand("/voice")).toEqual({
      isExplicitCommand: true,
      payload: "",
    });
  });

  it("identifies free-text expenses while ignoring greetings, dates, and bare trip codes", () => {
    expect(looksLikeTextExpense("Beli bensin 150rb di SPBU Kuta BALI-012")).toBe(
      true,
    );
    expect(looksLikeTextExpense("Parkir bus Rp 50.000 untuk BALI-012")).toBe(
      true,
    );
    expect(looksLikeTextExpense("Makan siang sopir 85000 BALI-012")).toBe(true);
    expect(looksLikeTextExpense("/voice Beli es batu 20rb")).toBe(true);

    expect(looksLikeTextExpense("Halo")).toBe(false);
    expect(looksLikeTextExpense("Terima kasih")).toBe(false);
    expect(looksLikeTextExpense("23/12")).toBe(false);
    expect(looksLikeTextExpense("2026-12-23")).toBe(false);
    expect(looksLikeTextExpense("BALI-012")).toBe(false);
    expect(looksLikeTextExpense("VILA-UBUD-01")).toBe(false);
    expect(looksLikeTextExpense("/start")).toBe(false);
    expect(looksLikeTextExpense("/voice")).toBe(false);
  });
});

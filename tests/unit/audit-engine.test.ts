import { describe, expect, it } from "vitest";
import {
  evaluateReceiptAudit,
  hammingDistanceHex64,
  type AuditEvaluationInput,
  type AuditThresholds,
} from "@/domain/audit-engine";

const DEFAULT_THRESHOLDS: AuditThresholds = {
  markup_warn_pct: 10,
  markup_red_pct: 20,
  markup_min_diff_idr: 10000,
  budget_info_pct: 80,
  budget_warn_pct: 90,
  budget_red_pct: 100,
  min_confidence: 0.75,
  high_value_threshold_idr: 1000000,
  phash_max_distance: 8,
  max_receipt_age_days: 30,
};

function baseInput(
  overrides?: Partial<AuditEvaluationInput>,
): AuditEvaluationInput {
  return {
    now: new Date("2026-12-26T05:00:00.000Z"),
    thresholds: DEFAULT_THRESHOLDS,
    receipt: {
      id: "rcpt-new",
      source: "telegram_image",
      vendorId: "vendor-1",
      vendorNormalizedName: "toko sari rasa",
      receiptNumber: "INV-001",
      docDate: "2026-12-23",
      totalAmount: 185000,
      subtotal: 185000,
      discount: 0,
      taxAndFee: 0,
      category: "konsumsi",
      costCenterId: "cc-bali-012",
      fileSha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      imagePhash: "0000000000000000",
      confidence: 0.94,
      isReadable: true,
      isHandwritten: false,
      hasVisibleEdits: false,
      items: [
        {
          rawName: "Nasi Kotak",
          normalizedName: "nasi kotak",
          qty: 5,
          unit: "porsi",
          unitPrice: 37000,
          amount: 185000,
        },
      ],
    },
    costCenter: {
      id: "cc-bali-012",
      type: "trip",
      code: "BALI-012",
      startDate: "2026-12-22",
      endDate: "2026-12-25",
    },
    priorReceipts: [],
    referencePrices: [
      {
        normalizedName: "air galon",
        unit: "galon",
        price: 20000,
        validFrom: "2026-01-01",
      },
    ],
    historicalItemPrices: [],
    budget: {
      budgetAmount: 2000000,
      spentAmount: 0,
      pendingAmount: 0,
    },
    ...overrides,
  };
}

describe("hammingDistanceHex64", () => {
  it("computes exact bit distance for 64-bit hex strings", () => {
    expect(hammingDistanceHex64("0000000000000000", "0000000000000000")).toBe(0);
    expect(hammingDistanceHex64("0000000000000000", "00000000000000ff")).toBe(8);
    expect(hammingDistanceHex64("0000000000000000", "00000000000001ff")).toBe(9);
  });
});

describe("evaluateReceiptAudit - T-01 clean receipt", () => {
  it("returns green and auto_recorded when all rules pass", () => {
    const result = evaluateReceiptAudit(baseInput());
    expect(result.flag).toBe("green");
    expect(result.suggestedStatus).toBe("auto_recorded");
    expect(result.findings).toHaveLength(0);
    expect(result.duplicateOf).toBeNull();
  });
});

describe("evaluateReceiptAudit - Duplicate rules (D-01..D-07)", () => {
  it("T-03 / D-01: flags identical SHA-256 as red, even against rejected receipt", () => {
    const input = baseInput({
      priorReceipts: [
        {
          id: "rcpt-rejected",
          status: "rejected",
          vendorId: "vendor-9",
          vendorNormalizedName: "other",
          receiptNumber: "OLD-1",
          docDate: "2026-12-20",
          totalAmount: 99999,
          fileSha256:
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          imagePhash: "ffffffffffffffff",
        },
      ],
    });
    const res = evaluateReceiptAudit(input);
    expect(res.flag).toBe("red");
    expect(res.suggestedStatus).toBe("needs_review");
    expect(res.findings.map((f) => f.ruleId)).toContain("D-01");
    expect(res.duplicateOf).toBe("rcpt-rejected");
  });

  it("T-04 / D-02: flags same vendor and same receipt number as red (ignoring rejected)", () => {
    const input = baseInput({
      priorReceipts: [
        {
          id: "rcpt-rejected",
          status: "rejected",
          vendorId: "vendor-1",
          vendorNormalizedName: "toko sari rasa",
          receiptNumber: "INV-001",
          docDate: "2026-12-23",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "ffffffffffffffff",
        },
      ],
    });
    expect(evaluateReceiptAudit(input).flag).toBe("green");

    const active = baseInput({
      priorReceipts: [
        {
          id: "rcpt-prev",
          status: "auto_recorded",
          vendorId: "vendor-1",
          vendorNormalizedName: "toko sari rasa",
          receiptNumber: "INV-001",
          docDate: "2026-12-23",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "ffffffffffffffff",
        },
      ],
    });
    const res = evaluateReceiptAudit(active);
    expect(res.flag).toBe("red");
    expect(res.findings.map((f) => f.ruleId)).toContain("D-02");
    expect(res.duplicateOf).toBe("rcpt-prev");
  });

  it("T-04 / D-03: flags same vendor, date, total when one or both receipt numbers are empty", () => {
    const input = baseInput({
      receipt: {
        ...baseInput().receipt,
        receiptNumber: null,
      },
      priorReceipts: [
        {
          id: "rcpt-prev",
          status: "approved",
          vendorId: "vendor-1",
          vendorNormalizedName: "toko sari rasa",
          receiptNumber: "INV-001",
          docDate: "2026-12-23",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "ffffffffffffffff",
        },
      ],
    });
    const res = evaluateReceiptAudit(input);
    expect(res.flag).toBe("red");
    expect(res.findings.map((f) => f.ruleId)).toContain("D-03");
  });

  it("T-04 / D-04 & D-05: checks perceptual hash distance <= 8 with same vs different total", () => {
    const sameTotal = baseInput({
      receipt: {
        ...baseInput().receipt,
        receiptNumber: "INV-DIFF",
        imagePhash: "00000000000000ff", // distance 8 from 0000000000000000
      },
      priorReceipts: [
        {
          id: "rcpt-prev",
          status: "auto_recorded",
          vendorId: "vendor-2",
          vendorNormalizedName: "warung lain",
          receiptNumber: "INV-OTHER",
          docDate: "2026-12-20",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "0000000000000000",
        },
      ],
    });
    const resRed = evaluateReceiptAudit(sameTotal);
    expect(resRed.flag).toBe("red");
    expect(resRed.findings.map((f) => f.ruleId)).toContain("D-04");

    const diffTotal = baseInput({
      receipt: {
        ...baseInput().receipt,
        receiptNumber: "INV-DIFF",
        totalAmount: 190000,
        subtotal: 190000,
        items: [
          {
            rawName: "Nasi Kotak",
            normalizedName: "nasi kotak",
            qty: 5,
            unit: "porsi",
            unitPrice: 38000,
            amount: 190000,
          },
        ],
        imagePhash: "00000000000000ff",
      },
      priorReceipts: [
        {
          id: "rcpt-prev",
          status: "auto_recorded",
          vendorId: "vendor-2",
          vendorNormalizedName: "warung lain",
          receiptNumber: "INV-OTHER",
          docDate: "2026-12-20",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "0000000000000000",
        },
      ],
    });
    const resYellow = evaluateReceiptAudit(diffTotal);
    expect(resYellow.flag).toBe("yellow");
    expect(resYellow.findings.map((f) => f.ruleId)).toContain("D-05");

    // Distance 9 should NOT trigger D-04 or D-05
    const dist9 = baseInput({
      receipt: {
        ...baseInput().receipt,
        receiptNumber: "INV-DIFF",
        imagePhash: "00000000000001ff",
      },
      priorReceipts: sameTotal.priorReceipts,
    });
    expect(evaluateReceiptAudit(dist9).findings).toHaveLength(0);
  });

  it("D-06: flags same vendor, same total, 1 day apart as yellow", () => {
    const input = baseInput({
      receipt: {
        ...baseInput().receipt,
        receiptNumber: "INV-002",
        docDate: "2026-12-24",
      },
      priorReceipts: [
        {
          id: "rcpt-prev",
          status: "auto_recorded",
          vendorId: "vendor-1",
          vendorNormalizedName: "toko sari rasa",
          receiptNumber: "INV-001",
          docDate: "2026-12-23",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "ffffffffffffffff",
        },
      ],
    });
    const res = evaluateReceiptAudit(input);
    expect(res.flag).toBe("yellow");
    expect(res.findings.map((f) => f.ruleId)).toContain("D-06");
  });

  it("T-05 / D-07: flags same vendor, date, total with different receipt numbers as yellow", () => {
    const input = baseInput({
      receipt: {
        ...baseInput().receipt,
        receiptNumber: "INV-002",
      },
      priorReceipts: [
        {
          id: "rcpt-prev",
          status: "auto_recorded",
          vendorId: "vendor-1",
          vendorNormalizedName: "toko sari rasa",
          receiptNumber: "INV-001",
          docDate: "2026-12-23",
          totalAmount: 185000,
          fileSha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          imagePhash: "ffffffffffffffff",
        },
      ],
    });
    const res = evaluateReceiptAudit(input);
    expect(res.flag).toBe("yellow");
    expect(res.suggestedStatus).toBe("needs_review");
    expect(res.findings.map((f) => f.ruleId)).toContain("D-07");
  });
});

describe("evaluateReceiptAudit - Markup rules (M-01, M-02) & boundaries", () => {
  it("T-06 / M-01: 10 galon @Rp26.000 vs Rp20.000 (30%, diff Rp60.000) -> red", () => {
    const input = baseInput({
      receipt: {
        ...baseInput().receipt,
        totalAmount: 260000,
        subtotal: 260000,
        items: [
          {
            rawName: "Air Galon",
            normalizedName: "air galon",
            qty: 10,
            unit: "galon",
            unitPrice: 26000,
            amount: 260000,
          },
        ],
      },
    });
    const res = evaluateReceiptAudit(input);
    expect(res.flag).toBe("red");
    expect(res.findings.map((f) => f.ruleId)).toContain("M-01");
  });

  it("T-07 / M-02: 10 galon @Rp23.000 vs Rp20.000 (15%, diff Rp30.000) -> yellow", () => {
    const input = baseInput({
      receipt: {
        ...baseInput().receipt,
        totalAmount: 230000,
        subtotal: 230000,
        items: [
          {
            rawName: "Air Galon",
            normalizedName: "air galon",
            qty: 10,
            unit: "galon",
            unitPrice: 23000,
            amount: 230000,
          },
        ],
      },
    });
    const res = evaluateReceiptAudit(input);
    expect(res.flag).toBe("yellow");
    expect(res.findings.map((f) => f.ruleId)).toContain("M-02");
  });

  it("respects exact boundaries: 10% (none), 20% (M-02), < Rp10.000 line diff (none), cheaper (none)", () => {
    // Exactly 10% (Rp22.000 * 10, diff Rp20.000) -> NOT flagged (> 10%)
    const exact10 = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 220000,
          subtotal: 220000,
          items: [
            {
              rawName: "Air Galon",
              normalizedName: "air galon",
              qty: 10,
              unit: "galon",
              unitPrice: 22000,
              amount: 220000,
            },
          ],
        },
      }),
    );
    expect(exact10.findings).toHaveLength(0);

    // Exactly 20% (Rp24.000 * 10, diff Rp40.000) -> M-02 (>10% to 20%)
    const exact20 = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 240000,
          subtotal: 240000,
          items: [
            {
              rawName: "Air Galon",
              normalizedName: "air galon",
              qty: 10,
              unit: "galon",
              unitPrice: 24000,
              amount: 240000,
            },
          ],
        },
      }),
    );
    expect(exact20.flag).toBe("yellow");
    expect(exact20.findings.map((f) => f.ruleId)).toContain("M-02");

    // 30% markup but line diff Rp6.000 (< Rp10.000) -> NOT flagged
    const smallDiff = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 26000,
          subtotal: 26000,
          items: [
            {
              rawName: "Air Galon",
              normalizedName: "air galon",
              qty: 1,
              unit: "galon",
              unitPrice: 26000,
              amount: 26000,
            },
          ],
        },
      }),
    );
    expect(smallDiff.findings).toHaveLength(0);

    // Cheaper than reference -> NOT flagged
    const cheaper = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 150000,
          subtotal: 150000,
          items: [
            {
              rawName: "Air Galon",
              normalizedName: "air galon",
              qty: 10,
              unit: "galon",
              unitPrice: 15000,
              amount: 150000,
            },
          ],
        },
      }),
    );
    expect(cheaper.findings).toHaveLength(0);
  });

  it("falls back to median of last 5 approved/auto_recorded prices (min 3 in 90 days)", () => {
    // Only 2 historical records -> no reference price -> not flagged
    const twoHistory = evaluateReceiptAudit(
      baseInput({
        referencePrices: [],
        historicalItemPrices: [
          { normalizedName: "tiket masuk", unit: "pcs", unitPrice: 50000, docDate: "2026-12-01" },
          { normalizedName: "tiket masuk", unit: "pcs", unitPrice: 50000, docDate: "2026-12-10" },
        ],
        receipt: {
          ...baseInput().receipt,
          totalAmount: 700000,
          subtotal: 700000,
          items: [
            {
              rawName: "Tiket Masuk",
              normalizedName: "tiket masuk",
              qty: 10,
              unit: "pcs",
              unitPrice: 70000,
              amount: 700000,
            },
          ],
        },
      }),
    );
    expect(twoHistory.findings).toHaveLength(0);

    // 3 historical records with median 50.000 -> 70.000 is +40% -> M-01
    const threeHistory = evaluateReceiptAudit(
      baseInput({
        referencePrices: [],
        historicalItemPrices: [
          { normalizedName: "tiket masuk", unit: "pcs", unitPrice: 48000, docDate: "2026-12-01" },
          { normalizedName: "tiket masuk", unit: "pcs", unitPrice: 50000, docDate: "2026-12-05" },
          { normalizedName: "tiket masuk", unit: "pcs", unitPrice: 52000, docDate: "2026-12-10" },
        ],
        receipt: {
          ...baseInput().receipt,
          totalAmount: 700000,
          subtotal: 700000,
          items: [
            {
              rawName: "Tiket Masuk",
              normalizedName: "tiket masuk",
              qty: 10,
              unit: "pcs",
              unitPrice: 70000,
              amount: 700000,
            },
          ],
        },
      }),
    );
    expect(threeHistory.flag).toBe("red");
    expect(threeHistory.findings.map((f) => f.ruleId)).toContain("M-01");
  });
});

describe("evaluateReceiptAudit - Budget rules (B-01..B-04) & boundaries", () => {
  it("respects exact 80%, 90%, 100% boundaries and B-03 info does not change green flag", () => {
    // 80% exact (1.600.000 / 2.000.000) -> no finding
    const at80 = evaluateReceiptAudit(
      baseInput({
        budget: { budgetAmount: 2000000, spentAmount: 1415000, pendingAmount: 0 },
      }),
    );
    expect(at80.flag).toBe("green");
    expect(at80.findings).toHaveLength(0);

    // 85% (1.700.000 / 2.000.000) -> B-03 info, flag stays green, status auto_recorded
    const at85 = evaluateReceiptAudit(
      baseInput({
        budget: { budgetAmount: 2000000, spentAmount: 1515000, pendingAmount: 0 },
      }),
    );
    expect(at85.flag).toBe("green");
    expect(at85.suggestedStatus).toBe("auto_recorded");
    expect(at85.findings.map((f) => f.ruleId)).toEqual(["B-03"]);
    expect(at85.findings[0]?.severity).toBe("info");

    // 90% exact (1.800.000 / 2.000.000) -> B-03 info (since B-02 is > 90%)
    const at90 = evaluateReceiptAudit(
      baseInput({
        budget: { budgetAmount: 2000000, spentAmount: 1615000, pendingAmount: 0 },
      }),
    );
    expect(at90.flag).toBe("green");
    expect(at90.findings.map((f) => f.ruleId)).toEqual(["B-03"]);

    // T-08: 95% (1.900.000 / 2.000.000) -> B-02 yellow
    const at95 = evaluateReceiptAudit(
      baseInput({
        budget: { budgetAmount: 2000000, spentAmount: 1715000, pendingAmount: 0 },
      }),
    );
    expect(at95.flag).toBe("yellow");
    expect(at95.suggestedStatus).toBe("needs_review");
    expect(at95.findings.map((f) => f.ruleId)).toContain("B-02");

    // 100% exact (2.000.000 / 2.000.000) -> B-02 yellow (since B-01 is > 100%)
    const at100 = evaluateReceiptAudit(
      baseInput({
        budget: { budgetAmount: 2000000, spentAmount: 1815000, pendingAmount: 0 },
      }),
    );
    expect(at100.flag).toBe("yellow");
    expect(at100.findings.map((f) => f.ruleId)).toContain("B-02");

    // T-09: 105% (2.100.000 / 2.000.000) -> B-01 red
    const at105 = evaluateReceiptAudit(
      baseInput({
        budget: { budgetAmount: 2000000, spentAmount: 1915000, pendingAmount: 0 },
      }),
    );
    expect(at105.flag).toBe("red");
    expect(at105.suggestedStatus).toBe("needs_review");
    expect(at105.findings.map((f) => f.ruleId)).toContain("B-01");
  });

  it("B-04: flags yellow when cost center is known but budget is missing", () => {
    const res = evaluateReceiptAudit(
      baseInput({
        budget: null,
      }),
    );
    expect(res.flag).toBe("yellow");
    expect(res.suggestedStatus).toBe("needs_review");
    expect(res.findings.map((f) => f.ruleId)).toContain("B-04");
  });
});

describe("evaluateReceiptAudit - Quality rules (Q-01..Q-09) & boundaries", () => {
  it("Q-01 & Q-09: routes to needs_clarification when all findings are staff-clarifiable", () => {
    const missingCode = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, costCenterId: null },
        costCenter: null,
        budget: null,
      }),
    );
    expect(missingCode.flag).toBe("yellow");
    expect(missingCode.suggestedStatus).toBe("needs_clarification");
    expect(missingCode.findings.map((f) => f.ruleId)).toEqual(["Q-09"]);

    const missingDate = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, docDate: null },
      }),
    );
    expect(missingDate.flag).toBe("yellow");
    expect(missingDate.suggestedStatus).toBe("needs_clarification");
    expect(missingDate.findings.map((f) => f.ruleId)).toEqual(["Q-01"]);
  });

  it("Q-02: confidence boundary at 0.75 (clean) vs 0.749 (Q-02)", () => {
    const at75 = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, confidence: 0.75 },
      }),
    );
    expect(at75.findings).toHaveLength(0);

    const below75 = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, confidence: 0.749 },
      }),
    );
    expect(below75.flag).toBe("yellow");
    expect(below75.suggestedStatus).toBe("needs_clarification");
    expect(below75.findings.map((f) => f.ruleId)).toContain("Q-02");
  });

  it("Q-03: flags arithmetic mismatch in line items or total", () => {
    const mismatch = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 200000, // items sum to 185.000
        },
      }),
    );
    expect(mismatch.flag).toBe("yellow");
    expect(mismatch.suggestedStatus).toBe("needs_review");
    expect(mismatch.findings.map((f) => f.ruleId)).toContain("Q-03");
  });

  it("Q-04: flags future date, >30 days old, or outside trip dates (±1 day tolerance)", () => {
    const future = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, docDate: "2026-12-28" },
      }),
    );
    expect(future.findings.map((f) => f.ruleId)).toContain("Q-04");

    const tooOld = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, docDate: "2026-11-20" },
        costCenter: {
          id: "cc-villa",
          type: "villa",
          code: "VILLA-01",
          startDate: null,
          endDate: null,
        },
      }),
    );
    expect(tooOld.findings.map((f) => f.ruleId)).toContain("Q-04");

    // Trip is 2026-12-22..2026-12-25 -> 2026-12-21 is within 1-day tolerance (OK)
    const withinTolerance = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, docDate: "2026-12-21" },
      }),
    );
    expect(withinTolerance.findings).toHaveLength(0);

    // 2026-12-20 is 2 days before trip start -> Q-04
    const outsideTrip = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, docDate: "2026-12-20" },
      }),
    );
    expect(outsideTrip.findings.map((f) => f.ruleId)).toContain("Q-04");
  });

  it("T-12 / Q-05: flags visible edits as red and needs_review", () => {
    const res = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, hasVisibleEdits: true },
      }),
    );
    expect(res.flag).toBe("red");
    expect(res.suggestedStatus).toBe("needs_review");
    expect(res.findings.map((f) => f.ruleId)).toContain("Q-05");
  });

  it("Q-06, Q-07 (boundary Rp1.000.000), and Q-08 (voice/text source)", () => {
    const handwritten = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, isHandwritten: true },
      }),
    );
    expect(handwritten.findings.map((f) => f.ruleId)).toContain("Q-06");

    // Exactly Rp1.000.000 -> NOT Q-07
    const exact1M = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 1000000,
          subtotal: 1000000,
          items: [
            {
              rawName: "Catering",
              normalizedName: "catering",
              qty: 1,
              unit: "paket",
              unitPrice: 1000000,
              amount: 1000000,
            },
          ],
        },
      }),
    );
    expect(exact1M.findings).toHaveLength(0);

    // Rp1.000.001 -> Q-07
    const over1M = evaluateReceiptAudit(
      baseInput({
        receipt: {
          ...baseInput().receipt,
          totalAmount: 1000001,
          subtotal: 1000001,
          items: [
            {
              rawName: "Catering",
              normalizedName: "catering",
              qty: 1,
              unit: "paket",
              unitPrice: 1000001,
              amount: 1000001,
            },
          ],
        },
      }),
    );
    expect(over1M.findings.map((f) => f.ruleId)).toContain("Q-07");

    // Voice note source -> Q-08
    const voice = evaluateReceiptAudit(
      baseInput({
        receipt: { ...baseInput().receipt, source: "telegram_audio" },
      }),
    );
    expect(voice.findings.map((f) => f.ruleId)).toContain("Q-08");
  });
});

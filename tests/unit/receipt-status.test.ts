import { describe, expect, it } from "vitest";
import {
  extractCostCenterCodeCandidate,
  parseClarificationDate,
} from "@/domain/clarification";
import {
  canTransitionReceipt,
  InvalidReceiptTransitionError,
  transitionReceiptStatus,
  type ReceiptStatus,
  type ReceiptTransitionAction,
} from "@/domain/receipt-status";

describe("receipt status state machine", () => {
  it("allows valid transitions across the receipt lifecycle", () => {
    const validCases: Array<[ReceiptStatus, ReceiptTransitionAction, ReceiptStatus]> = [
      ["received", "start_extraction", "extracting"],
      ["extracting", "auto_record", "auto_recorded"],
      ["extracting", "request_clarification", "needs_clarification"],
      ["extracting", "flag_for_review", "needs_review"],
      ["extracting", "mark_failed", "failed"],
      ["failed", "retry_extraction", "extracting"],
      ["failed", "reject", "rejected"],
      ["needs_clarification", "auto_record", "auto_recorded"],
      ["needs_clarification", "flag_for_review", "needs_review"],
      ["needs_clarification", "retry_extraction", "extracting"],
      ["needs_review", "approve", "approved"],
      ["needs_review", "reject", "rejected"],
      ["needs_review", "request_revision", "revision_requested"],
      ["auto_recorded", "reopen", "needs_review"],
    ];

    for (const [fromStatus, action, expectedNext] of validCases) {
      expect(canTransitionReceipt(fromStatus, action)).toBe(true);
      expect(transitionReceiptStatus(fromStatus, action)).toBe(expectedNext);
    }
  });

  it("rejects invalid transitions and throws InvalidReceiptTransitionError", () => {
    const invalidCases: Array<[ReceiptStatus, ReceiptTransitionAction]> = [
      ["approved", "reject"],
      ["rejected", "approve"],
      ["received", "approve"],
      ["auto_recorded", "approve"],
      ["failed", "approve"],
    ];

    for (const [fromStatus, action] of invalidCases) {
      expect(canTransitionReceipt(fromStatus, action)).toBe(false);
      expect(() => transitionReceiptStatus(fromStatus, action)).toThrowError(
        InvalidReceiptTransitionError,
      );

      try {
        transitionReceiptStatus(fromStatus, action);
      } catch (err) {
        expect(err).toBeInstanceOf(InvalidReceiptTransitionError);
        if (err instanceof InvalidReceiptTransitionError) {
          expect(err.fromStatus).toBe(fromStatus);
          expect(err.action).toBe(action);
        }
      }
    }
  });
});

describe("clarification parsers", () => {
  it("parses Indonesian and ISO clarification dates", () => {
    const referenceDate = new Date("2026-05-10T00:00:00Z");

    expect(parseClarificationDate("23/12", referenceDate)).toBe("2026-12-23");
    expect(parseClarificationDate("23/12/2026", referenceDate)).toBe("2026-12-23");
    expect(parseClarificationDate("2026-12-23", referenceDate)).toBe("2026-12-23");
    expect(parseClarificationDate("32/12", referenceDate)).toBeNull();
    expect(parseClarificationDate("29/02/2025", referenceDate)).toBeNull();
    expect(parseClarificationDate("bukan tanggal", referenceDate)).toBeNull();
  });

  it("extracts cost center code candidates from staff replies", () => {
    expect(extractCostCenterCodeCandidate("BALI-012")).toBe("BALI-012");
    expect(extractCostCenterCodeCandidate("ini untuk BALI-012 ya")).toBe("BALI-012");
    expect(extractCostCenterCodeCandidate("   ")).toBeNull();
  });
});

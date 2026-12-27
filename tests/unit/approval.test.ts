import { describe, expect, it } from "vitest";
import { canMemberDecideReceipt } from "@/domain/approval";

describe("canMemberDecideReceipt - AUDIT_RULES §5 matrix", () => {
  it("requires non-empty reason for all human decisions", () => {
    const res = canMemberDecideReceipt({
      actorRole: "owner",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "needs_review",
      action: "approve",
      hasOverBudgetFinding: false,
      reason: "   ",
    });
    expect(res.allowed).toBe(false);
  });

  it("T-09: blocks Finance from approving over-budget (B-01), allows Owner", () => {
    const financeRes = canMemberDecideReceipt({
      actorRole: "finance",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "needs_review",
      action: "approve",
      hasOverBudgetFinding: true,
      reason: "Darurat operasional",
    });
    expect(financeRes.allowed).toBe(false);

    const ownerRes = canMemberDecideReceipt({
      actorRole: "owner",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "needs_review",
      action: "approve",
      hasOverBudgetFinding: true,
      reason: "Disetujui untuk kebutuhan tamu tambahan",
    });
    expect(ownerRes.allowed).toBe(true);
    if (ownerRes.allowed) {
      expect(ownerRes.nextStatus).toBe("approved");
    }
  });

  it("allows Finance to reject or request_revision even when B-01 exists", () => {
    const rejectRes = canMemberDecideReceipt({
      actorRole: "finance",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "needs_review",
      action: "reject",
      hasOverBudgetFinding: true,
      reason: "Melebihi anggaran tanpa izin",
    });
    expect(rejectRes.allowed).toBe(true);
  });

  it("blocks self-approval when actor phone matches submitting staff phone", () => {
    const financeSelf = canMemberDecideReceipt({
      actorRole: "finance",
      actorPhone: "+62 812-0000-0101",
      staffPhone: "6281200000101",
      currentStatus: "needs_review",
      action: "approve",
      hasOverBudgetFinding: false,
      reason: "Nota saya sendiri",
    });
    expect(financeSelf.allowed).toBe(false);

    const ownerSelf = canMemberDecideReceipt({
      actorRole: "owner",
      actorPhone: "0812-0000-0101",
      staffPhone: "6281200000101",
      currentStatus: "needs_review",
      action: "approve",
      hasOverBudgetFinding: false,
      reason: "Nota saya sendiri",
    });
    expect(ownerSelf.allowed).toBe(false);
  });

  it("allows Finance or Owner to reopen auto_recorded with a reason", () => {
    const res = canMemberDecideReceipt({
      actorRole: "finance",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "auto_recorded",
      action: "reopen",
      hasOverBudgetFinding: false,
      reason: "Perlu cek ulang kategori",
    });
    expect(res.allowed).toBe(true);
    if (res.allowed) {
      expect(res.nextStatus).toBe("needs_review");
    }
  });

  it("allows Finance or Owner to reject a failed receipt with a reason, but not approve it", () => {
    const rejectRes = canMemberDecideReceipt({
      actorRole: "finance",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "failed",
      action: "reject",
      hasOverBudgetFinding: false,
      reason: "Foto uji coba tidak valid",
    });
    expect(rejectRes.allowed).toBe(true);
    if (rejectRes.allowed) {
      expect(rejectRes.nextStatus).toBe("rejected");
    }

    const approveRes = canMemberDecideReceipt({
      actorRole: "owner",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "failed",
      action: "approve",
      hasOverBudgetFinding: false,
      reason: "Setujui langsung",
    });
    expect(approveRes.allowed).toBe(false);
  });

  it("rejects invalid status transitions", () => {
    const res = canMemberDecideReceipt({
      actorRole: "owner",
      actorPhone: "628111111111",
      staffPhone: "628222222222",
      currentStatus: "approved",
      action: "reject",
      hasOverBudgetFinding: false,
      reason: "Coba ubah",
    });
    expect(res.allowed).toBe(false);
  });
});

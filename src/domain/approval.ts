import {
  canTransitionReceipt,
  transitionReceiptStatus,
  type ReceiptStatus,
} from "./receipt-status";

export type DecisionActorRole = "owner" | "finance";
export type HumanDecisionAction =
  | "approve"
  | "reject"
  | "request_revision"
  | "reopen";

export interface DecisionCheckInput {
  actorRole: DecisionActorRole;
  actorPhone: string | null;
  staffPhone: string | null;
  currentStatus: ReceiptStatus;
  action: HumanDecisionAction;
  hasOverBudgetFinding: boolean;
  reason: string;
}

export type DecisionCheckResult =
  | { allowed: true; nextStatus: ReceiptStatus; normalizedReason: string }
  | { allowed: false; error: string };

function normalizePhoneDigits(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Validasi matriks persetujuan manusia sesuai docs/AUDIT_RULES.md §5.
 */
export function canMemberDecideReceipt(
  input: DecisionCheckInput,
): DecisionCheckResult {
  const normalizedReason = input.reason.trim();
  if (normalizedReason.length === 0) {
    return {
      allowed: false,
      error: "Alasan keputusan wajib diisi.",
    };
  }

  if (!canTransitionReceipt(input.currentStatus, input.action)) {
    return {
      allowed: false,
      error: `Aksi ini tidak dapat dilakukan untuk nota berstatus "${input.currentStatus}".`,
    };
  }

  // Nota yang diajukan oleh pemutus sendiri tidak boleh diputuskan sendiri.
  const actorDigits = normalizePhoneDigits(input.actorPhone);
  const staffDigits = normalizePhoneDigits(input.staffPhone);
  if (actorDigits && staffDigits && actorDigits === staffDigits) {
    return {
      allowed: false,
      error:
        input.actorRole === "finance"
          ? "Nota yang diajukan sendiri harus diputuskan oleh Pemilik Usaha."
          : "Nota yang diajukan sendiri harus diputuskan oleh Pemilik Usaha lainnya.",
    };
  }

  // Over-budget (B-01): hanya Pemilik Usaha yang boleh menyetujui.
  if (
    input.action === "approve" &&
    input.hasOverBudgetFinding &&
    input.actorRole !== "owner"
  ) {
    return {
      allowed: false,
      error: "Nota melebihi anggaran (B-01) hanya dapat disetujui oleh Pemilik Usaha.",
    };
  }

  const nextStatus = transitionReceiptStatus(input.currentStatus, input.action);
  return {
    allowed: true,
    nextStatus,
    normalizedReason,
  };
}

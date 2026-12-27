export type ReceiptStatus =
  | "received"
  | "extracting"
  | "auto_recorded"
  | "needs_clarification"
  | "needs_review"
  | "approved"
  | "rejected"
  | "revision_requested"
  | "failed";

export type ReceiptTransitionAction =
  | "start_extraction"
  | "auto_record"
  | "request_clarification"
  | "flag_for_review"
  | "mark_failed"
  | "retry_extraction"
  | "approve"
  | "reject"
  | "request_revision"
  | "reopen";

const ALLOWED_TRANSITIONS: Record<
  ReceiptStatus,
  Partial<Record<ReceiptTransitionAction, ReceiptStatus>>
> = {
  received: {
    start_extraction: "extracting",
  },
  extracting: {
    auto_record: "auto_recorded",
    request_clarification: "needs_clarification",
    flag_for_review: "needs_review",
    reject: "rejected",
    mark_failed: "failed",
  },
  failed: {
    retry_extraction: "extracting",
    reject: "rejected",
  },
  needs_clarification: {
    retry_extraction: "extracting",
    auto_record: "auto_recorded",
    flag_for_review: "needs_review",
  },
  needs_review: {
    approve: "approved",
    reject: "rejected",
    request_revision: "revision_requested",
  },
  revision_requested: {
    retry_extraction: "extracting",
    flag_for_review: "needs_review",
  },
  auto_recorded: {
    reopen: "needs_review",
  },
  approved: {},
  rejected: {},
};

export class InvalidReceiptTransitionError extends Error {
  readonly fromStatus: ReceiptStatus;
  readonly action: ReceiptTransitionAction;

  constructor(fromStatus: ReceiptStatus, action: ReceiptTransitionAction) {
    super(`Perpindahan status tidak valid: ${fromStatus} -> (${action})`);
    this.name = "InvalidReceiptTransitionError";
    this.fromStatus = fromStatus;
    this.action = action;
  }
}

export function canTransitionReceipt(
  fromStatus: ReceiptStatus,
  action: ReceiptTransitionAction,
): boolean {
  return Boolean(ALLOWED_TRANSITIONS[fromStatus]?.[action]);
}

export function transitionReceiptStatus(
  fromStatus: ReceiptStatus,
  action: ReceiptTransitionAction,
): ReceiptStatus {
  const next = ALLOWED_TRANSITIONS[fromStatus]?.[action];
  if (!next) {
    throw new InvalidReceiptTransitionError(fromStatus, action);
  }
  return next;
}

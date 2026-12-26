export type MemberRole = "owner" | "finance";

export type CostCenterType = "trip" | "villa";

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

export type ReceiptFlag = "green" | "yellow" | "red";

export interface OrganizationSettings {
  markup_warn_pct: number;
  markup_red_pct: number;
  markup_min_diff_idr: number;
  budget_info_pct: number;
  budget_warn_pct: number;
  budget_red_pct: number;
  min_confidence: number;
  high_value_threshold_idr: number;
  phash_max_distance: number;
  max_receipt_age_days: number;
}

export interface OrganizationRow {
  id: string;
  name: string;
  settings: OrganizationSettings;
  created_at: string;
}

export interface MemberRow {
  id: string;
  org_id: string;
  user_id: string;
  role: MemberRole;
  full_name: string;
  phone: string | null;
  created_at: string;
}

export interface CostCenterRow {
  id: string;
  org_id: string;
  type: CostCenterType;
  code: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ReceiptSummaryRow {
  id: string;
  org_id: string;
  receipt_number: string | null;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  status: ReceiptStatus;
  flag: ReceiptFlag;
  created_at: string;
  cost_centers: { code: string; name: string } | null;
  vendors: { name: string } | null;
}

export type InvoiceType = "dp" | "settlement" | "addon";
export type InvoiceStatus = "draft" | "approved" | "sent";

export interface InvoiceRow {
  id: string;
  org_id: string;
  cost_center_id: string;
  type: InvoiceType;
  client_name: string;
  amount: number;
  issued_date: string;
  status: InvoiceStatus;
  notes: string | null;
  created_at: string;
  cost_centers?: { code: string; name: string } | null;
}

export interface BankTransactionRow {
  id: string;
  org_id: string;
  txn_date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number | null;
  import_batch: string;
  created_at: string;
}

export interface MatchRow {
  id: string;
  org_id: string;
  bank_transaction_id: string;
  receipt_id: string | null;
  invoice_id: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  created_at: string;
}

export interface ReportTemplateRow {
  id: string;
  org_id: string;
  name: string;
  file_path: string;
  mapping: unknown;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
}

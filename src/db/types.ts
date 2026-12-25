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

import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { BankTransactionRow, MatchRow } from "@/db/types";
import type {
  InvoiceStatus,
  InvoiceType,
  ReconciliationInvoice,
  ReconciliationReceipt,
} from "@/domain/reconciliation";
import { ReconciliationClient } from "@/app/reconciliation/reconciliation-client";

interface ReceiptJoin {
  id: string;
  doc_date: string | null;
  total_amount: number | null;
  receipt_number: string | null;
  status: string;
  payment_method: string | null;
  vendors: { name: string } | null;
  cost_centers: { code: string } | null;
}

interface InvoiceJoin {
  id: string;
  issued_date: string;
  amount: number;
  client_name: string;
  type: InvoiceType;
  status: InvoiceStatus;
  cost_centers: { code: string } | null;
}

export default async function ReconciliationPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [txnsRes, receiptsRes, invoicesRes, matchesRes, reviewCountRes] =
    await Promise.all([
      supabase
        .from("bank_transactions")
        .select(
          "id, org_id, txn_date, description, debit, credit, balance, import_batch, created_at",
        )
        .eq("org_id", auth.organization.id)
        .order("txn_date", { ascending: false }),
      supabase
        .from("receipts")
        .select(
          "id, doc_date, total_amount, receipt_number, status, payment_method, vendors(name), cost_centers(code)",
        )
        .eq("org_id", auth.organization.id)
        .in("status", ["auto_recorded", "approved"]),
      supabase
        .from("invoices")
        .select(
          "id, issued_date, amount, client_name, type, status, cost_centers(code)",
        )
        .eq("org_id", auth.organization.id),
      supabase
        .from("matches")
        .select(
          "id, org_id, bank_transaction_id, receipt_id, invoice_id, confirmed_by, confirmed_at, created_at",
        )
        .eq("org_id", auth.organization.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("receipts")
        .select("id", { count: "exact", head: true })
        .eq("org_id", auth.organization.id)
        .eq("status", "needs_review"),
    ]);

  const bankTransactions = (txnsRes.data ?? []) as BankTransactionRow[];
  const receipts: ReconciliationReceipt[] = (
    (receiptsRes.data ?? []) as unknown as ReceiptJoin[]
  ).map((r) => ({
    id: r.id,
    docDate: r.doc_date,
    totalAmount: r.total_amount,
    vendorName: r.vendors?.name ?? null,
    receiptNumber: r.receipt_number,
    costCenterCode: r.cost_centers?.code ?? null,
    status: r.status,
    paymentMethod: r.payment_method,
  }));
  const invoices: ReconciliationInvoice[] = (
    (invoicesRes.data ?? []) as unknown as InvoiceJoin[]
  ).map((i) => ({
    id: i.id,
    issuedDate: i.issued_date,
    amount: i.amount,
    clientName: i.client_name,
    costCenterCode: i.cost_centers?.code ?? null,
    type: i.type,
    status: i.status,
  }));
  const matches = (matchesRes.data ?? []) as MatchRow[];

  return (
    <DashboardShell
      auth={auth}
      activeNav="reconciliation"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Rekonsiliasi Mutasi Bank
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Cocokkan mutasi rekening CSV dengan nota pengeluaran dan invoice pendapatan (±3 hari).
        </p>
      </div>

      <ReconciliationClient
        bankTransactions={bankTransactions}
        receipts={receipts}
        invoices={invoices}
        matches={matches}
      />
    </DashboardShell>
  );
}

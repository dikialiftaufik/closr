import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";
import { PeriodClosingPanel } from "@/app/closing/period-closing-panel";
import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import {
  buildPeriodClosingChecklist,
  collectAvailablePeriodMonths,
  extractJakartaPeriodMonth,
  isValidPeriodMonth,
  type PeriodStatus,
} from "@/domain/periods";
import type { InvoiceStatus } from "@/domain/reconciliation";
import { formatDateId, formatRupiah } from "@/lib/format";

interface ReceiptClosingJoin {
  id: string;
  status: string;
  total_amount: number | null;
  payment_method: string | null;
  doc_date: string | null;
  created_at: string;
  vendors: { name: string } | null;
}

interface PeriodRow {
  id: string;
  month: string;
  status: PeriodStatus;
  closed_by: string | null;
  closed_at: string | null;
}

export default async function ClosingPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { period: requestedPeriod } = await searchParams;
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [
    receiptsRes,
    txnsRes,
    invoicesRes,
    matchesRes,
    periodsRes,
    membersRes,
    reviewCountRes,
  ] = await Promise.all([
    supabase
      .from("receipts")
      .select(
        "id, status, total_amount, payment_method, doc_date, created_at, vendors(name)",
      )
      .eq("org_id", auth.organization.id),
    supabase
      .from("bank_transactions")
      .select("id, txn_date, description, debit, credit")
      .eq("org_id", auth.organization.id),
    supabase
      .from("invoices")
      .select("id, client_name, amount, status, issued_date")
      .eq("org_id", auth.organization.id),
    supabase
      .from("matches")
      .select("bank_transaction_id, receipt_id, invoice_id")
      .eq("org_id", auth.organization.id),
    supabase
      .from("periods")
      .select("id, month, status, closed_by, closed_at")
      .eq("org_id", auth.organization.id)
      .order("month", { ascending: false }),
    supabase
      .from("members")
      .select("user_id, full_name")
      .eq("org_id", auth.organization.id),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .eq("status", "needs_review"),
  ]);

  const rawReceipts = (receiptsRes.data ?? []) as unknown as ReceiptClosingJoin[];
  const rawTxns = (txnsRes.data ?? []) as Array<{
    id: string;
    txn_date: string;
    description: string;
    debit: number;
    credit: number;
  }>;
  const rawInvoices = (invoicesRes.data ?? []) as Array<{
    id: string;
    client_name: string;
    amount: number;
    status: InvoiceStatus;
    issued_date: string;
  }>;
  const rawMatches = (matchesRes.data ?? []) as Array<{
    bank_transaction_id: string;
    receipt_id: string | null;
    invoice_id: string | null;
  }>;
  const periods = (periodsRes.data ?? []) as PeriodRow[];

  const memberNameMap = new Map<string, string>();
  for (const m of (membersRes.data ?? []) as Array<{
    user_id: string;
    full_name: string;
  }>) {
    memberNameMap.set(m.user_id, m.full_name);
  }

  const fallbackMonth =
    extractJakartaPeriodMonth(new Date().toISOString()) ?? "2026-12";
  const availableMonths = collectAvailablePeriodMonths({
    receipts: rawReceipts.map((r) => ({
      docDate: r.doc_date,
      createdAt: r.created_at,
    })),
    bankTransactions: rawTxns.map((b) => ({ txnDate: b.txn_date })),
    invoices: rawInvoices.map((i) => ({ issuedDate: i.issued_date })),
    periods: periods.map((p) => ({ month: p.month })),
    fallbackMonth,
  });

  const selectedMonth =
    requestedPeriod && isValidPeriodMonth(requestedPeriod)
      ? requestedPeriod
      : (availableMonths[0] ?? fallbackMonth);

  if (!availableMonths.includes(selectedMonth)) {
    availableMonths.unshift(selectedMonth);
  }

  const selectedPeriodRow = periods.find((p) => p.month === selectedMonth);
  const periodStatus: PeriodStatus = selectedPeriodRow?.status ?? "open";

  const checklist = buildPeriodClosingChecklist({
    month: selectedMonth,
    receipts: rawReceipts.map((r) => ({
      id: r.id,
      status: r.status,
      totalAmount: r.total_amount !== null ? Number(r.total_amount) : null,
      vendorName: r.vendors?.name ?? null,
      paymentMethod: r.payment_method,
      docDate: r.doc_date,
      createdAt: r.created_at,
    })),
    bankTransactions: rawTxns.map((b) => ({
      id: b.id,
      txnDate: b.txn_date,
      description: b.description,
      debit: Number(b.debit),
      credit: Number(b.credit),
    })),
    invoices: rawInvoices.map((i) => ({
      id: i.id,
      clientName: i.client_name,
      amount: Number(i.amount),
      status: i.status,
      issuedDate: i.issued_date,
    })),
    matches: rawMatches.map((m) => ({
      bankTransactionId: m.bank_transaction_id,
      receiptId: m.receipt_id ?? null,
      invoiceId: m.invoice_id ?? null,
    })),
  });

  const closedMonthsList = periods
    .filter((p) => p.status === "closed")
    .map((p) => ({
      month: p.month,
      closedAt: p.closed_at,
      closedByName: p.closed_by
        ? (memberNameMap.get(p.closed_by) ?? null)
        : null,
    }));

  const checklistItems = [
    {
      key: "hanging",
      title: "Nota menggantung (belum selesai ditinjau / butuh klarifikasi)",
      count: checklist.hangingReceipts.length,
      href: "/review",
      actionLabel: "Buka Antrean Tinjauan",
      details: checklist.hangingReceipts.slice(0, 5).map((r) => ({
        id: r.id,
        label: r.vendorName ?? "Nota",
        value: formatRupiah(r.totalAmount ?? 0),
        href: `/receipts/${r.id}`,
      })),
    },
    {
      key: "unmatched-bank",
      title: "Mutasi bank tanpa pasangan",
      count: checklist.unmatchedBankTransactions.length,
      href: "/reconciliation",
      actionLabel: "Buka Rekonsiliasi",
      details: checklist.unmatchedBankTransactions.slice(0, 5).map((b) => ({
        id: b.id,
        label: `${b.description} (${formatDateId(b.txnDate)})`,
        value: formatRupiah(b.debit > 0 ? b.debit : b.credit),
        href: "/reconciliation",
      })),
    },
    {
      key: "unreconciled-receipts",
      title: "Nota non-tunai tercatat yang belum dipasangkan ke mutasi bank",
      count: checklist.unreconciledNonCashReceipts.length,
      href: "/reconciliation",
      actionLabel: "Cocokkan / Tandai Tunai",
      details: checklist.unreconciledNonCashReceipts.slice(0, 5).map((r) => ({
        id: r.id,
        label: r.vendorName ?? "Nota",
        value: formatRupiah(r.totalAmount ?? 0),
        href: `/receipts/${r.id}`,
      })),
    },
    {
      key: "draft-invoices",
      title: "Invoice masih berstatus draf (belum disetujui)",
      count: checklist.draftInvoices.length,
      href: "/invoices",
      actionLabel: "Tinjau Invoice",
      details: checklist.draftInvoices.slice(0, 5).map((i) => ({
        id: i.id,
        label: i.clientName,
        value: formatRupiah(i.amount),
        href: "/invoices",
      })),
    },
  ];

  return (
    <DashboardShell
      auth={auth}
      activeNav="closing"
      pendingReviewCount={reviewCountRes.count ?? 0}
    >
      <div>
        <h1 className="text-xl font-semibold text-foreground">
          Tutup Buku & Penguncian Periode
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pastikan seluruh nota, mutasi rekening, dan invoice pada periode berjalan sudah bersih, lalu tutup periode agar data terkunci.
        </p>
      </div>

      <PeriodClosingPanel
        selectedMonth={selectedMonth}
        availableMonths={availableMonths}
        periodStatus={periodStatus}
        closedAt={selectedPeriodRow?.closed_at ?? null}
        closedByName={
          selectedPeriodRow?.closed_by
            ? (memberNameMap.get(selectedPeriodRow.closed_by) ?? null)
            : null
        }
        isReadyToClose={checklist.isReadyToClose}
        actorRole={auth.member.role}
        closedMonthsList={closedMonthsList}
      />

      <div className="space-y-4">
        {checklistItems.map((section) => {
          const isClean = section.count === 0;
          return (
            <section
              key={section.key}
              className="rounded-xl border border-slate-200 bg-surface p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {isClean ? (
                    <CheckCircle2
                      className="h-5 w-5 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="h-5 w-5 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {section.title}
                    </h2>
                    <p className="text-xs text-slate-600">
                      {isClean
                        ? "Bersih (0 item)"
                        : `${section.count} item perlu ditindaklanjuti`}
                    </p>
                  </div>
                </div>

                {!isClean && periodStatus === "open" && (
                  <Link
                    href={section.href}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-primary hover:bg-slate-50"
                  >
                    <span>{section.actionLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>

              {section.details.length > 0 && (
                <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 pt-2">
                  {section.details.map((d) => (
                    <li
                      key={d.id}
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <Link
                        href={d.href}
                        className="font-medium text-slate-700 hover:text-primary hover:underline"
                      >
                        {d.label}
                      </Link>
                      <span className="tabular-nums text-slate-700">{d.value}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </DashboardShell>
  );
}

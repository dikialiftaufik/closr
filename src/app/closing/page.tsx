import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import {
  buildClosingChecklist,
  type InvoiceStatus,
} from "@/domain/reconciliation";
import { formatDateId, formatRupiah } from "@/lib/format";

interface ReceiptClosingJoin {
  id: string;
  status: string;
  total_amount: number | null;
  payment_method: string | null;
  vendors: { name: string } | null;
}

export default async function ClosingPage() {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [receiptsRes, txnsRes, invoicesRes, matchesRes, reviewCountRes] =
    await Promise.all([
      supabase
        .from("receipts")
        .select("id, status, total_amount, payment_method, vendors(name)")
        .eq("org_id", auth.organization.id),
      supabase
        .from("bank_transactions")
        .select("id, txn_date, description, debit, credit")
        .eq("org_id", auth.organization.id),
      supabase
        .from("invoices")
        .select("id, client_name, amount, status")
        .eq("org_id", auth.organization.id),
      supabase
        .from("matches")
        .select("bank_transaction_id, receipt_id, invoice_id")
        .eq("org_id", auth.organization.id),
      supabase
        .from("receipts")
        .select("id", { count: "exact", head: true })
        .eq("org_id", auth.organization.id)
        .eq("status", "needs_review"),
    ]);

  const checklist = buildClosingChecklist({
    receipts: ((receiptsRes.data ?? []) as unknown as ReceiptClosingJoin[]).map(
      (r) => ({
        id: r.id,
        status: r.status,
        totalAmount: r.total_amount,
        vendorName: r.vendors?.name ?? null,
        paymentMethod: r.payment_method,
      }),
    ),
    bankTransactions: (txnsRes.data ?? []).map((b) => ({
      id: b.id as string,
      txnDate: b.txn_date as string,
      description: b.description as string,
      debit: Number(b.debit),
      credit: Number(b.credit),
    })),
    invoices: (invoicesRes.data ?? []).map((i) => ({
      id: i.id as string,
      clientName: i.client_name as string,
      amount: Number(i.amount),
      status: i.status as InvoiceStatus,
    })),
    matches: (matchesRes.data ?? []).map((m) => ({
      bankTransactionId: m.bank_transaction_id as string,
      receiptId: (m.receipt_id as string | null) ?? null,
      invoiceId: (m.invoice_id as string | null) ?? null,
    })),
  });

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
          Daftar Periksa Tutup Buku
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Pastikan seluruh nota, mutasi rekening, dan invoice sudah bersih sebelum periode ditutup.
        </p>
      </div>

      <div
        className={`flex items-center justify-between gap-4 rounded-xl border p-5 ${
          checklist.isReadyToClose
            ? "border-emerald-200 bg-emerald-50"
            : "border-amber-200 bg-amber-50/70"
        }`}
      >
        <div className="flex items-center gap-3">
          {checklist.isReadyToClose ? (
            <CheckCircle2 className="h-6 w-6 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-6 w-6 shrink-0 text-warning" aria-hidden="true" />
          )}
          <div>
            <p className="text-sm font-semibold text-foreground">
              {checklist.isReadyToClose
                ? "Semua daftar periksa bersih — siap tutup buku"
                : "Masih ada item yang perlu diselesaikan sebelum tutup buku"}
            </p>
            <p className="text-xs text-slate-600">
              {checklist.isReadyToClose
                ? "Tidak ada nota menggantung, mutasi tanpa pasangan, atau invoice draf."
                : "Klik tautan pada masing-masing bagian di bawah untuk menyelesaikan masalah."}
            </p>
          </div>
        </div>
      </div>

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

                {!isClean && (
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

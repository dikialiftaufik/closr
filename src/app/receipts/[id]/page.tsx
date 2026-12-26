import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Copy,
  FileImage,
  History,
  MessageSquareText,
  Mic,
  ShieldAlert,
} from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { FlagBadge } from "@/components/flag-badge";
import { ReceiptImageViewer } from "@/components/receipt-image-viewer";
import { StatusBadge } from "@/components/status-badge";
import { requireMember } from "@/db/auth";
import { getClosedPeriodMonths } from "@/db/m6-service";
import { createReceiptSignedUrl } from "@/db/storage";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { ReceiptFlag, ReceiptStatus } from "@/db/types";
import { extractPeriodMonth, formatPeriodMonthLabel } from "@/domain/periods";
import { formatDateId, formatDateTimeId, formatRupiah } from "@/lib/format";
import { AUDIT_ACTION_LABELS, RECEIPT_SOURCE_LABELS } from "@/lib/labels";
import { ReceiptDetailClient } from "./receipt-detail-client";

interface ReceiptDetailRow {
  id: string;
  org_id: string;
  source: string;
  receipt_number: string | null;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  cost_center_id: string | null;
  payment_method: "cash" | "transfer" | "card" | "ewallet" | "other" | null;
  file_path: string | null;
  extraction: { _meta?: { raw_text?: string } } | null;
  confidence: number | null;
  status: ReceiptStatus;
  flag: ReceiptFlag;
  duplicate_of: string | null;
  created_at: string;
  vendors: { name: string } | null;
  cost_centers: { code: string; name: string } | null;
  staff: { name: string } | null;
}

interface FindingRow {
  id: string;
  rule_id: string;
  severity: "info" | "yellow" | "red";
  message: string;
  evidence: Record<string, unknown>;
}

interface ReceiptItemRow {
  id: string;
  raw_name: string;
  qty: number;
  unit: string;
  unit_price: number;
  amount: number;
}

interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_type: "member" | "staff" | "system";
  action: string;
  reason: string | null;
  created_at: string;
}

export default async function ReceiptDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();

  const { data: receiptRaw, error } = await supabase
    .from("receipts")
    .select(
      "id, org_id, source, receipt_number, doc_date, total_amount, category, cost_center_id, payment_method, file_path, extraction, confidence, status, flag, duplicate_of, created_at, vendors(name), cost_centers(code, name), staff(name)",
    )
    .eq("org_id", auth.organization.id)
    .eq("id", id)
    .maybeSingle();

  if (error || !receiptRaw) {
    notFound();
  }

  const receipt = receiptRaw as unknown as ReceiptDetailRow;

  const [findingsRes, itemsRes, logsRes, costCentersRes, membersRes, duplicateRes] =
    await Promise.all([
      supabase
        .from("audit_findings")
        .select("id, rule_id, severity, message, evidence")
        .eq("org_id", auth.organization.id)
        .eq("receipt_id", receipt.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("receipt_items")
        .select("id, raw_name, qty, unit, unit_price, amount")
        .eq("org_id", auth.organization.id)
        .eq("receipt_id", receipt.id),
      supabase
        .from("audit_logs")
        .select("id, actor_id, actor_type, action, reason, created_at")
        .eq("org_id", auth.organization.id)
        .eq("entity_type", "receipt")
        .eq("entity_id", receipt.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("cost_centers")
        .select("id, code, name")
        .eq("org_id", auth.organization.id)
        .eq("is_active", true)
        .order("code", { ascending: true }),
      supabase
        .from("members")
        .select("user_id, full_name")
        .eq("org_id", auth.organization.id),
      receipt.duplicate_of
        ? supabase
            .from("receipts")
            .select(
              "id, receipt_number, doc_date, total_amount, status, flag, file_path, vendors(name), cost_centers(code)",
            )
            .eq("org_id", auth.organization.id)
            .eq("id", receipt.duplicate_of)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const findings = (findingsRes.data ?? []) as FindingRow[];
  const items = (itemsRes.data ?? []) as ReceiptItemRow[];
  const logs = (logsRes.data ?? []) as AuditLogRow[];
  const costCenters = (costCentersRes.data ?? []) as Array<{
    id: string;
    code: string;
    name: string;
  }>;

  const memberNameMap = new Map<string, string>();
  for (const m of (membersRes.data ?? []) as Array<{
    user_id: string;
    full_name: string;
  }>) {
    memberNameMap.set(m.user_id, m.full_name);
  }

  let signedImageUrl: string | null = null;
  if (receipt.file_path) {
    try {
      signedImageUrl = await createReceiptSignedUrl(
        supabase,
        receipt.file_path,
        300,
      );
    } catch {
      signedImageUrl = null;
    }
  }

  const duplicateReceipt = duplicateRes.data as unknown as {
    id: string;
    receipt_number: string | null;
    doc_date: string | null;
    total_amount: number | null;
    status: ReceiptStatus;
    flag: ReceiptFlag;
    file_path: string | null;
    vendors: { name: string } | null;
    cost_centers: { code: string } | null;
  } | null;

  let duplicateSignedUrl: string | null = null;
  if (duplicateReceipt?.file_path) {
    try {
      duplicateSignedUrl = await createReceiptSignedUrl(
        supabase,
        duplicateReceipt.file_path,
        300,
      );
    } catch {
      duplicateSignedUrl = null;
    }
  }

  const hasOverBudgetFinding = findings.some((f) => f.rule_id === "B-01");
  const closedMonths = await getClosedPeriodMonths(supabase, auth.organization.id);
  const receiptMonth = extractPeriodMonth(receipt.doc_date);
  const isPeriodLocked = Boolean(receiptMonth && closedMonths.has(receiptMonth));
  const lockedPeriodLabel =
    isPeriodLocked && receiptMonth
      ? formatPeriodMonthLabel(receiptMonth)
      : null;
  const isAudioFile =
    receipt.file_path?.toLowerCase().endsWith(".ogg") ?? false;
  const isTextSource =
    receipt.source === "telegram_text" || receipt.source === "whatsapp_text";
  const rawStaffText = receipt.extraction?._meta?.raw_text ?? null;

  return (
    <DashboardShell auth={auth} activeNav="receipts">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/review"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Kembali ke Antrean</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {receipt.vendors?.name ?? "Detail Nota"}
            </h1>
            <FlagBadge flag={receipt.flag} />
            <StatusBadge status={receipt.status} />
          </div>
          <p className="text-xs text-slate-600">
            Pengirim: {receipt.staff?.name ?? "Manual"} · Sumber:{" "}
            {RECEIPT_SOURCE_LABELS[receipt.source] ?? receipt.source} · Masuk{" "}
            {formatDateTimeId(receipt.created_at)}
            {receipt.confidence !== null
              ? ` · Keyakinan AI ${Math.round(Number(receipt.confidence) * 100)}%`
              : ""}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Kiri: Foto Nota (5 kolom di desktop) */}
        <div className="space-y-5 lg:col-span-5">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                {isAudioFile ? (
                  <Mic className="h-4 w-4 text-primary" aria-hidden="true" />
                ) : isTextSource ? (
                  <MessageSquareText
                    className="h-4 w-4 text-primary"
                    aria-hidden="true"
                  />
                ) : (
                  <FileImage
                    className="h-4 w-4 text-primary"
                    aria-hidden="true"
                  />
                )}
                {isAudioFile
                  ? "Pesan Suara (Voice Note)"
                  : isTextSource
                    ? "Catatan Teks Staf (Tanpa Foto)"
                    : "Foto Nota Asli"}
              </span>
              {signedImageUrl && (
                <span className="text-[11px] text-slate-500">
                  Tautan aman (5 menit)
                </span>
              )}
            </div>
            <div className="flex min-h-72 items-center justify-center bg-slate-100 p-4">
              {signedImageUrl ? (
                <ReceiptImageViewer
                  src={signedImageUrl}
                  alt={`Bukti nota ${receipt.vendors?.name ?? receipt.id}`}
                  isPdf={receipt.file_path?.toLowerCase().endsWith(".pdf") ?? false}
                  isAudio={isAudioFile}
                />
              ) : isTextSource ? (
                <div className="w-full space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-left">
                  <p className="text-xs font-semibold text-warning">
                    Dikirim sebagai teks tanpa foto bukti
                  </p>
                  <p className="whitespace-pre-wrap text-sm text-slate-800">
                    {rawStaffText ?? "Teks asli tidak tersimpan."}
                  </p>
                </div>
              ) : (
                <p className="text-center text-xs text-slate-500">
                  Foto nota tidak tersedia atau belum diunggah.
                </p>
              )}
            </div>
          </section>

          {/* Nota Pembanding Berdampingan jika ada dugaan ganda */}
          {duplicateReceipt && (
            <section className="overflow-hidden rounded-xl border border-danger/30 bg-surface">
              <div className="flex items-center justify-between border-b border-danger/20 bg-red-50 px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Nota Pembanding (Dugaan Ganda)
                </span>
                <Link
                  href={`/receipts/${duplicateReceipt.id}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Buka nota ini
                </Link>
              </div>
              <div className="space-y-3 p-4">
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-500">Vendor</dt>
                    <dd className="font-medium text-foreground">
                      {duplicateReceipt.vendors?.name ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Total</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {duplicateReceipt.total_amount !== null
                        ? formatRupiah(Number(duplicateReceipt.total_amount))
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Tanggal</dt>
                    <dd className="font-medium text-foreground">
                      {duplicateReceipt.doc_date
                        ? formatDateId(duplicateReceipt.doc_date)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">No. Nota</dt>
                    <dd className="font-medium text-foreground">
                      {duplicateReceipt.receipt_number ?? "—"}
                    </dd>
                  </div>
                </dl>
                {duplicateSignedUrl && (
                  <ReceiptImageViewer
                    src={duplicateSignedUrl}
                    alt="Foto nota pembanding"
                    isPdf={
                      duplicateReceipt.file_path?.toLowerCase().endsWith(".pdf") ??
                      false
                    }
                    maxHeightClass="max-h-64"
                  />
                )}
              </div>
            </section>
          )}
        </div>

        {/* Kanan: Temuan, Data yang Bisa Dikoreksi, Baris Item, Riwayat (7 kolom) */}
        <div className="space-y-5 lg:col-span-7">
          {/* Temuan Audit */}
          <section className="rounded-xl border border-slate-200 bg-surface p-5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">
                Hasil Pemeriksaan Aturan ({findings.length})
              </h2>
            </div>

            {findings.length === 0 ? (
              <p className="mt-3 text-sm text-success">
                Tidak ada temuan janggal pada nota ini.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {findings.map((finding) => (
                  <li
                    key={finding.id}
                    className={`rounded-lg border p-3 text-sm ${
                      finding.severity === "red"
                        ? "border-danger/30 bg-red-50/70"
                        : finding.severity === "yellow"
                          ? "border-warning/30 bg-warning-bg/70"
                          : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${
                          finding.severity === "red"
                            ? "bg-danger text-white"
                            : finding.severity === "yellow"
                              ? "bg-warning text-white"
                              : "bg-slate-600 text-white"
                        }`}
                      >
                        {finding.rule_id}
                      </span>
                      <p className="text-slate-800">{finding.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Data Nota & Tombol Keputusan */}
          <ReceiptDetailClient
            receipt={{
              id: receipt.id,
              status: receipt.status,
              vendorName: receipt.vendors?.name ?? null,
              receiptNumber: receipt.receipt_number,
              docDate: receipt.doc_date,
              costCenterId: receipt.cost_center_id,
              category: receipt.category,
              totalAmount:
                receipt.total_amount !== null
                  ? Number(receipt.total_amount)
                  : null,
              paymentMethod: receipt.payment_method,
            }}
            costCenters={costCenters}
            actorRole={auth.member.role}
            hasOverBudgetFinding={hasOverBudgetFinding}
            isPeriodLocked={isPeriodLocked}
            lockedPeriodLabel={lockedPeriodLabel}
          />

          {/* Rincian Baris Item */}
          {items.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h2 className="text-base font-semibold text-foreground">
                  Rincian Item ({items.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="px-4 py-2.5">Item</th>
                      <th className="px-4 py-2.5 text-right">Qty</th>
                      <th className="px-4 py-2.5 text-right">Harga Satuan</th>
                      <th className="px-4 py-2.5 text-right">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5 font-medium text-foreground">
                          {item.raw_name}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                          {Number(item.qty)} {item.unit}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                          {formatRupiah(Number(item.unit_price))}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                          {formatRupiah(Number(item.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Riwayat Jejak Audit Nota */}
          <section className="rounded-xl border border-slate-200 bg-surface p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-base font-semibold text-foreground">
                Riwayat Nota
              </h2>
            </div>
            {logs.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Belum ada catatan riwayat.
              </p>
            ) : (
              <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-4">
                {logs.map((log) => {
                  const actorLabel =
                    log.actor_type === "system"
                      ? "Sistem"
                      : log.actor_type === "staff"
                        ? receipt.staff?.name ?? "Staf"
                        : (log.actor_id
                            ? memberNameMap.get(log.actor_id)
                            : null) ?? "Pengguna";

                  return (
                    <li key={log.id} className="text-xs">
                      <p className="font-medium text-foreground">
                        {AUDIT_ACTION_LABELS[log.action] ?? log.action} ·{" "}
                        <span className="font-normal text-slate-600">
                          {actorLabel}
                        </span>
                      </p>
                      {log.reason && (
                        <p className="mt-0.5 text-slate-700">{log.reason}</p>
                      )}
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {formatDateTimeId(log.created_at)}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}

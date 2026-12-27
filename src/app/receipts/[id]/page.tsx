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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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

  const [
    findingsRes,
    itemsRes,
    logsRes,
    costCentersRes,
    membersRes,
    duplicateRes,
    pendingReviewRes,
  ] = await Promise.all([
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
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .in("status", ["needs_review", "failed"]),
  ]);

  const findings = (findingsRes.data ?? []) as FindingRow[];
  const items = (itemsRes.data ?? []) as ReceiptItemRow[];
  const logs = (logsRes.data ?? []) as AuditLogRow[];
  const costCenters = (costCentersRes.data ?? []) as Array<{
    id: string;
    code: string;
    name: string;
  }>;
  const pendingReviewCount = pendingReviewRes.count ?? 0;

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
  const vendorTitle = receipt.vendors?.name ?? "Detail Nota";

  return (
    <DashboardShell
      auth={auth}
      activeNav="receipts"
      pendingReviewCount={pendingReviewCount}
      breadcrumbs={[
        { label: "Daftar Nota", href: "/receipts" },
        { label: vendorTitle },
      ]}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="-ml-2 h-7 w-fit gap-1.5 px-2 text-xs text-muted-foreground hover:text-primary"
          >
            <Link href="/review">
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Kembali ke Antrean</span>
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {vendorTitle}
            </h1>
            <FlagBadge flag={receipt.flag} />
            <StatusBadge status={receipt.status} />
          </div>
          <p className="text-xs text-muted-foreground">
            Pengirim: {receipt.staff?.name ?? "Manual"} · Sumber:{" "}
            {RECEIPT_SOURCE_LABELS[receipt.source] ?? receipt.source} · Masuk{" "}
            {formatDateTimeId(receipt.created_at)}
            {receipt.confidence !== null
              ? ` · Keyakinan AI ${Math.round(Number(receipt.confidence) * 100)}%`
              : ""}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-6 pb-20 lg:grid-cols-12 lg:pb-0">
        {/* Kiri: Foto Nota (5 kolom; sticky hanya saat tidak ada nota pembanding agar tidak saling timpa) */}
        <div
          className={`flex min-w-0 flex-col gap-5 lg:col-span-5 ${
            duplicateReceipt ? "" : "lg:sticky lg:top-20"
          }`}
        >
          <Card className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                {isAudioFile ? (
                  <Mic className="size-4 text-primary" aria-hidden="true" />
                ) : isTextSource ? (
                  <MessageSquareText
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                ) : (
                  <FileImage
                    className="size-4 text-primary"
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
                <span className="text-[11px] text-muted-foreground">
                  Tautan aman (5 menit)
                </span>
              )}
            </CardHeader>
            <CardContent className="flex min-h-72 items-center justify-center bg-muted/40 p-4">
              {signedImageUrl ? (
                <ReceiptImageViewer
                  src={signedImageUrl}
                  alt={`Bukti nota ${receipt.vendors?.name ?? receipt.id}`}
                  isPdf={
                    receipt.file_path?.toLowerCase().endsWith(".pdf") ?? false
                  }
                  isAudio={isAudioFile}
                  maxHeightClass={
                    duplicateReceipt ? "max-h-[420px]" : "max-h-[540px]"
                  }
                />
              ) : isTextSource ? (
                <div className="flex w-full flex-col gap-2 rounded-lg border border-warning/30 bg-warning-bg/70 p-4 text-left">
                  <p className="text-xs font-semibold text-warning">
                    Dikirim sebagai teks tanpa foto bukti
                  </p>
                  <p className="whitespace-pre-wrap text-sm text-foreground">
                    {rawStaffText ?? "Teks asli tidak tersimpan."}
                  </p>
                </div>
              ) : (
                <p className="text-center text-xs text-muted-foreground">
                  Foto nota tidak tersedia atau belum diunggah.
                </p>
              )}
            </CardContent>
          </Card>

          {duplicateReceipt && (
            <Card className="overflow-hidden border-danger/30">
              <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-danger/20 bg-danger-bg/80 px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger">
                  <Copy className="size-4" aria-hidden="true" />
                  Nota Pembanding (Dugaan Ganda)
                </span>
                <Link
                  href={`/receipts/${duplicateReceipt.id}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Buka nota ini
                </Link>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 p-4">
                <dl className="grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Vendor</dt>
                    <dd className="font-medium text-foreground">
                      {duplicateReceipt.vendors?.name ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Total</dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {duplicateReceipt.total_amount !== null
                        ? formatRupiah(Number(duplicateReceipt.total_amount))
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Tanggal</dt>
                    <dd className="font-medium text-foreground">
                      {duplicateReceipt.doc_date
                        ? formatDateId(duplicateReceipt.doc_date)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">No. Nota</dt>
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
                      duplicateReceipt.file_path
                        ?.toLowerCase()
                        .endsWith(".pdf") ?? false
                    }
                    maxHeightClass="max-h-64"
                  />
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Kanan: Temuan, Data yang Bisa Dikoreksi, Baris Item, Riwayat (7 kolom) */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <CardTitle className="text-base">
                  Hasil Pemeriksaan Aturan ({findings.length})
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {findings.length === 0 ? (
                <p className="text-sm text-success">
                  Tidak ada temuan janggal pada nota ini.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {findings.map((finding) => (
                    <li
                      key={finding.id}
                      className={`rounded-lg border p-3 text-sm ${
                        finding.severity === "red"
                          ? "border-danger/30 bg-danger-bg/70"
                          : finding.severity === "yellow"
                            ? "border-warning/30 bg-warning-bg/70"
                            : "border-border bg-muted/40"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <Badge
                          variant="outline"
                          className={`mt-0.5 shrink-0 rounded px-1.5 py-0 font-mono text-xs font-semibold ${
                            finding.severity === "red"
                              ? "border-danger bg-danger text-white"
                              : finding.severity === "yellow"
                                ? "border-warning bg-warning text-white"
                                : "border-muted-foreground/30 bg-muted text-foreground"
                          }`}
                        >
                          {finding.rule_id}
                        </Badge>
                        <p className="leading-relaxed text-foreground">
                          {finding.message}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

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

          {items.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="text-base">
                  Rincian Item ({items.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="px-4">Item</TableHead>
                        <TableHead className="px-4 text-right">Qty</TableHead>
                        <TableHead className="px-4 text-right">
                          Harga Satuan
                        </TableHead>
                        <TableHead className="px-4 text-right">
                          Jumlah
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="px-4 font-medium text-foreground">
                            {item.raw_name}
                          </TableCell>
                          <TableCell className="px-4 text-right tabular-nums text-muted-foreground">
                            {Number(item.qty)} {item.unit}
                          </TableCell>
                          <TableCell className="px-4 text-right tabular-nums text-muted-foreground">
                            {formatRupiah(Number(item.unit_price))}
                          </TableCell>
                          <TableCell className="px-4 text-right font-medium tabular-nums text-foreground">
                            {formatRupiah(Number(item.amount))}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <History className="size-4 text-primary" aria-hidden="true" />
                <CardTitle className="text-base">Riwayat Nota</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Belum ada catatan riwayat.
                </p>
              ) : (
                <ol className="flex flex-col gap-3 border-l border-border pl-4">
                  {logs.map((log) => {
                    const actorLabel =
                      log.actor_type === "system"
                        ? "Sistem"
                        : log.actor_type === "staff"
                          ? (receipt.staff?.name ?? "Staf")
                          : ((log.actor_id
                              ? memberNameMap.get(log.actor_id)
                              : null) ?? "Pengguna");

                    return (
                      <li key={log.id} className="flex flex-col gap-0.5 text-xs">
                        <p className="font-medium text-foreground">
                          {AUDIT_ACTION_LABELS[log.action] ?? log.action} ·{" "}
                          <span className="font-normal text-muted-foreground">
                            {actorLabel}
                          </span>
                        </p>
                        {log.reason && (
                          <p className="text-foreground/85">{log.reason}</p>
                        )}
                        <p className="text-[11px] text-muted-foreground">
                          {formatDateTimeId(log.created_at)}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardShell>
  );
}

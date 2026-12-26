"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Download,
  Eye,
  FileSpreadsheet,
  Info,
  Scale,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { previewReportAction } from "@/app/actions/m5-actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import { StatCard } from "@/components/ui/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ParsedReportTemplate } from "@/db/m5-service";
import {
  BUILTIN_REPORT_META,
  BUILTIN_REPORT_TYPES,
  type BuiltinReportType,
  type ReportCostCenterInput,
} from "@/domain/reports";
import type { ReportPreviewTable } from "@/lib/excel-reports";
import { formatRupiah } from "@/lib/format";

interface ReportViewerProps {
  availablePeriods: string[];
  costCenters: ReportCostCenterInput[];
  templates: ParsedReportTemplate[];
  initialPreview?: ReportPreviewTable | null;
}

const DEFAULT_BUILTIN: BuiltinReportType = BUILTIN_REPORT_TYPES[0];
const DEFAULT_TEMPLATE_OPTION = `builtin:${DEFAULT_BUILTIN}`;

function parseTemplateSelection(value: string): {
  source: "builtin" | "custom";
  builtinType?: BuiltinReportType;
  templateId?: string;
} {
  if (value.startsWith("custom:")) {
    return {
      source: "custom",
      templateId: value.slice("custom:".length),
    };
  }
  const builtinKey = value.slice("builtin:".length) as BuiltinReportType;
  return {
    source: "builtin",
    builtinType: BUILTIN_REPORT_TYPES.includes(builtinKey)
      ? builtinKey
      : DEFAULT_BUILTIN,
  };
}

function isCurrencyHeader(header: string): boolean {
  const lower = header.toLowerCase();
  if (/jumlah\s*nota/i.test(lower)) return false;
  if (lower.includes("(rp)")) return true;
  return /\b(nominal|pendapatan|pengeluaran|laba|rugi|debit|kredit|harga|nilai|biaya|amount|total)\b/i.test(
    lower,
  );
}

export function ReportViewer({
  availablePeriods,
  costCenters,
  templates,
  initialPreview = null,
}: ReportViewerProps) {
  const approvedTemplates = useMemo(
    () => templates.filter((t) => t.approved_by !== null),
    [templates],
  );
  const unapprovedCount = useMemo(
    () => templates.filter((t) => t.approved_by === null).length,
    [templates],
  );

  const [selectedTemplate, setSelectedTemplate] = useState<string>(
    DEFAULT_TEMPLATE_OPTION,
  );
  const [period, setPeriod] = useState<string>("");
  const [costCenterId, setCostCenterId] = useState<string>("");
  const [preview, setPreview] = useState<ReportPreviewTable | null>(
    initialPreview,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (initialPreview) return;
    startTransition(async () => {
      const res = await previewReportAction({
        source: "builtin",
        builtinType: DEFAULT_BUILTIN,
        period: null,
        costCenterId: null,
      });
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "Gagal menyusun pratinjau laporan.");
        return;
      }
      setPreview(res.data);
    });
  }, [initialPreview]);

  const selection = useMemo(
    () => parseTemplateSelection(selectedTemplate),
    [selectedTemplate],
  );

  const selectedBuiltinMeta =
    selection.source === "builtin" && selection.builtinType
      ? BUILTIN_REPORT_META[selection.builtinType]
      : null;

  const selectedCustomTemplate =
    selection.source === "custom" && selection.templateId
      ? approvedTemplates.find((t) => t.id === selection.templateId) ?? null
      : null;

  function handlePreview() {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await previewReportAction({
        source: selection.source,
        builtinType: selection.builtinType,
        templateId: selection.templateId,
        period: period || null,
        costCenterId: costCenterId || null,
      });

      if (!res.ok || !res.data) {
        const msg = res.error ?? "Gagal menyusun pratinjau laporan.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      setPreview(res.data);
      toast.success("Pratinjau laporan berhasil diperbarui.");
    });
  }

  function buildExportUrl(format: "xlsx" | "csv"): string {
    const params = new URLSearchParams();
    params.set("source", selection.source);
    if (selection.source === "builtin" && selection.builtinType) {
      params.set("builtinType", selection.builtinType);
    }
    if (selection.source === "custom" && selection.templateId) {
      params.set("templateId", selection.templateId);
    }
    params.set("format", selection.source === "custom" ? "xlsx" : format);
    if (period) {
      params.set("period", period);
    }
    if (costCenterId) {
      params.set("costCenterId", costCenterId);
    }
    return `/api/reports/export?${params.toString()}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="gap-4 py-5">
        <CardHeader className="pb-0">
          <CardTitle className="text-base">Pengaturan &amp; Unduhan Laporan</CardTitle>
          <CardDescription>
            Saring sumber data terlebih dahulu sebelum meninjau atau mengunduh berkas Excel dan CSV.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-template" className="text-xs">
                Pilih Template
              </Label>
              <select
                id="report-template"
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <optgroup label="Template Bawaan">
                  {BUILTIN_REPORT_TYPES.map((type) => (
                    <option key={type} value={`builtin:${type}`}>
                      {BUILTIN_REPORT_META[type].title}
                    </option>
                  ))}
                </optgroup>
                {approvedTemplates.length > 0 && (
                  <optgroup label="Template Perusahaan">
                    {approvedTemplates.map((tpl) => (
                      <option key={tpl.id} value={`custom:${tpl.id}`}>
                        {tpl.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {selectedBuiltinMeta && (
                <p className="text-xs text-muted-foreground">
                  {selectedBuiltinMeta.description}
                </p>
              )}
              {selectedCustomTemplate && (
                <p className="text-xs text-muted-foreground">
                  Template perusahaan · Sheet: {selectedCustomTemplate.mapping.sheetName}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-period" className="text-xs">
                Pilih Periode
              </Label>
              <select
                id="report-period"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">Semua Periode</option>
                {availablePeriods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-cost-center" className="text-xs">
                Pilih Trip / Vila
              </Label>
              <select
                id="report-cost-center"
                value={costCenterId}
                onChange={(e) => setCostCenterId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">Semua Trip &amp; Vila</option>
                {costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.code} — {cc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {unapprovedCount > 0 && (
            <Alert className="border-amber-200 bg-warning-bg/50">
              <Info className="size-4 text-warning" aria-hidden="true" />
              <AlertDescription className="text-xs text-foreground">
                <span>
                  Ada {unapprovedCount} template perusahaan yang belum disetujui.{" "}
                  <Link
                    href="/templates"
                    className="font-semibold text-primary hover:underline"
                  >
                    Tinjau di halaman Template
                  </Link>{" "}
                  agar dapat dipakai di sini.
                </span>
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
            <Button type="button" disabled={isPending} onClick={handlePreview}>
              <Eye className="size-4" aria-hidden="true" />
              <span>{isPending ? "Menyusun…" : "Pratinjau"}</span>
            </Button>

            <Button variant="outline" asChild>
              <a href={buildExportUrl("xlsx")}>
                <FileSpreadsheet
                  className="size-4 text-success"
                  aria-hidden="true"
                />
                <span>Unduh Excel</span>
              </a>
            </Button>

            {selection.source === "builtin" && (
              <Button variant="outline" asChild>
                <a href={buildExportUrl("csv")}>
                  <Download
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span>Unduh CSV</span>
                </a>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {errorMsg && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {preview && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Total Pendapatan"
              value={formatRupiah(preview.summary.total_revenue)}
              Icon={TrendingUp}
              tone="success"
            />
            <StatCard
              label="Total Pengeluaran"
              value={formatRupiah(preview.summary.total_expense)}
              Icon={TrendingDown}
              tone="default"
            />
            <StatCard
              label="Laba / Rugi Draf"
              value={formatRupiah(preview.summary.profit)}
              Icon={Scale}
              tone={preview.summary.profit >= 0 ? "success" : "danger"}
            />
          </div>

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <CardTitle className="text-base">
                    Pratinjau (maksimal 10 baris)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {preview.summary.company_name} · Periode:{" "}
                    {preview.summary.period} · Cakupan:{" "}
                    {preview.summary.cost_center_name}
                  </CardDescription>
                </div>
                <Badge variant="secondary" className="tabular-nums">
                  {preview.totalRows === 0
                    ? "0 baris"
                    : `Menampilkan ${preview.rows.length} dari ${preview.totalRows} baris`}
                </Badge>
              </div>
            </CardHeader>

            {preview.warnings.length > 0 && (
              <div className="border-b border-amber-200 bg-warning-bg px-6 py-2.5 text-xs text-warning">
                {preview.warnings.map((warn, idx) => (
                  <p key={idx}>{warn}</p>
                ))}
              </div>
            )}

            <CardContent className="p-0">
              {preview.totalRows === 0 ? (
                <EmptyState
                  Icon={FileSpreadsheet}
                  title="Tidak ada data pada filter ini"
                  description="Coba pilih periode lain atau ubah cakupan trip/vila untuk menampilkan rincian laporan."
                  className="rounded-none border-0 py-14"
                />
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      {preview.headers.map((header, idx) => {
                        const isNumericCol =
                          isCurrencyHeader(header) ||
                          /jumlah\s*nota/i.test(header);
                        return (
                          <TableHead
                            key={`${header}-${idx}`}
                            className={
                              isNumericCol
                                ? "px-4 text-right text-xs font-medium text-muted-foreground"
                                : "px-4 text-xs font-medium text-muted-foreground"
                            }
                          >
                            {header}
                          </TableHead>
                        );
                      })}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.rows.map((row, rowIdx) => (
                      <TableRow key={rowIdx}>
                        {row.map((cell, cellIdx) => {
                          const header = preview.headers[cellIdx] ?? "";
                          const isNumber = typeof cell === "number";
                          const formatted = isNumber
                            ? isCurrencyHeader(header)
                              ? formatRupiah(cell)
                              : cell.toLocaleString("id-ID")
                            : cell || "-";

                          return (
                            <TableCell
                              key={cellIdx}
                              className={
                                isNumber
                                  ? "px-4 py-3 text-right font-medium tabular-nums text-foreground"
                                  : "whitespace-normal px-4 py-3 text-foreground/85"
                              }
                            >
                              {formatted}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

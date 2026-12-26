"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Download,
  Eye,
  FileSpreadsheet,
  Info,
} from "lucide-react";
import { previewReportAction } from "@/app/actions/m5-actions";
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
        setErrorMsg(res.error ?? "Gagal menyusun pratinjau laporan.");
        return;
      }

      setPreview(res.data);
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
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="report-template"
              className="block text-xs font-medium text-slate-700"
            >
              Pilih Template
            </label>
            <select
              id="report-template"
              value={selectedTemplate}
              onChange={(e) => setSelectedTemplate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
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
              <p className="mt-1.5 text-xs text-slate-500">
                {selectedBuiltinMeta.description}
              </p>
            )}
            {selectedCustomTemplate && (
              <p className="mt-1.5 text-xs text-slate-500">
                Template perusahaan · Sheet: {selectedCustomTemplate.mapping.sheetName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="report-period"
              className="block text-xs font-medium text-slate-700"
            >
              Pilih Periode
            </label>
            <select
              id="report-period"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              <option value="">Semua Periode</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-cost-center"
              className="block text-xs font-medium text-slate-700"
            >
              Pilih Trip / Vila
            </label>
            <select
              id="report-cost-center"
              value={costCenterId}
              onChange={(e) => setCostCenterId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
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
          <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-600">
            <Info
              className="h-3.5 w-3.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <span>
              Ada {unapprovedCount} template perusahaan yang belum disetujui.{" "}
              <Link
                href="/templates"
                className="font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Tinjau di halaman Template
              </Link>{" "}
              agar dapat dipakai di sini.
            </span>
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={isPending}
            onClick={handlePreview}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>{isPending ? "Menyusun…" : "Tampilkan Pratinjau"}</span>
          </button>

          <a
            href={buildExportUrl("xlsx")}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <FileSpreadsheet className="h-4 w-4 text-success" aria-hidden="true" />
            <span>Unduh Excel (.xlsx)</span>
          </a>

          {selection.source === "builtin" && (
            <a
              href={buildExportUrl("csv")}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Download className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>Unduh CSV (.csv)</span>
            </a>
          )}
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </div>
      )}

      {preview && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-surface p-4">
              <p className="text-xs font-medium text-slate-600">
                Total Pendapatan
              </p>
              <p className="mt-1 text-right text-xl font-semibold tabular-nums text-success">
                {formatRupiah(preview.summary.total_revenue)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-surface p-4">
              <p className="text-xs font-medium text-slate-600">
                Total Pengeluaran
              </p>
              <p className="mt-1 text-right text-xl font-semibold tabular-nums text-foreground">
                {formatRupiah(preview.summary.total_expense)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-surface p-4">
              <p className="text-xs font-medium text-slate-600">
                Laba / Rugi Draf
              </p>
              <p
                className={`mt-1 text-right text-xl font-semibold tabular-nums ${
                  preview.summary.profit >= 0 ? "text-success" : "text-danger"
                }`}
              >
                {formatRupiah(preview.summary.profit)}
              </p>
            </div>
          </div>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Pratinjau (maksimal 10 baris)
                </h2>
                <p className="text-xs text-slate-600">
                  {preview.summary.company_name} · Periode:{" "}
                  {preview.summary.period} · Cakupan:{" "}
                  {preview.summary.cost_center_name}
                </p>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium tabular-nums text-slate-700">
                {preview.totalRows === 0
                  ? "0 baris"
                  : `Menampilkan ${preview.rows.length} dari ${preview.totalRows} baris`}
              </span>
            </div>

            {preview.warnings.length > 0 && (
              <div className="border-b border-amber-200 bg-warning-bg px-5 py-2.5 text-xs text-warning">
                {preview.warnings.map((warn, idx) => (
                  <p key={idx}>{warn}</p>
                ))}
              </div>
            )}

            {preview.totalRows === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-slate-600">
                Tidak ada data di periode ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      {preview.headers.map((header, idx) => (
                        <th
                          key={`${header}-${idx}`}
                          className={
                            isCurrencyHeader(header) || /jumlah\s*nota/i.test(header)
                              ? "whitespace-nowrap px-4 py-3 text-right"
                              : "whitespace-nowrap px-4 py-3"
                          }
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.map((row, rowIdx) => (
                      <tr key={rowIdx} className="hover:bg-slate-50/70">
                        {row.map((cell, cellIdx) => {
                          const header = preview.headers[cellIdx] ?? "";
                          const isNumber = typeof cell === "number";
                          const formatted = isNumber
                            ? isCurrencyHeader(header)
                              ? formatRupiah(cell)
                              : cell.toLocaleString("id-ID")
                            : cell || "-";

                          return (
                            <td
                              key={cellIdx}
                              className={
                                isNumber
                                  ? "whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-foreground"
                                  : "px-4 py-3 text-slate-700"
                              }
                            >
                              {formatted}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

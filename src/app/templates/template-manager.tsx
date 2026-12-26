"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Info,
  Upload,
} from "lucide-react";
import { approveTemplateMappingAction } from "@/app/actions/m5-actions";
import type { ParsedReportTemplate } from "@/db/m5-service";
import {
  ALL_TEMPLATE_FIELDS,
  MAX_TEMPLATE_FILE_BYTES,
  TEMPLATE_FIELD_LABELS,
  type TemplateField,
  type TemplateMapping,
} from "@/domain/reports";
import { formatDateTimeId } from "@/lib/format";

interface TemplateManagerProps {
  initialTemplates: ParsedReportTemplate[];
}

function buildInitialDraftMappings(
  templates: ParsedReportTemplate[],
): Record<string, TemplateMapping> {
  const result: Record<string, TemplateMapping> = {};
  for (const template of templates) {
    result[template.id] = template.mapping;
  }
  return result;
}

export function TemplateManager({ initialTemplates }: TemplateManagerProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [templates, setTemplates] =
    useState<ParsedReportTemplate[]>(initialTemplates);
  const [draftMappings, setDraftMappings] = useState<
    Record<string, TemplateMapping>
  >(() => buildInitialDraftMappings(initialTemplates));

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [isRefreshing, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);

    if (file && templateName.trim().length === 0) {
      setTemplateName(file.name.replace(/\.xlsx$/i, ""));
    }
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedFile) {
      setErrorMsg("Pilih file template berformat .xlsx terlebih dahulu.");
      return;
    }

    if (!selectedFile.name.toLowerCase().endsWith(".xlsx")) {
      setErrorMsg(
        "Hanya file Excel (.xlsx) yang didukung untuk template perusahaan.",
      );
      return;
    }

    if (selectedFile.size > MAX_TEMPLATE_FILE_BYTES) {
      setErrorMsg("Ukuran file template melebihi batas maksimal 2 MB.");
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("name", templateName.trim());

    setIsUploading(true);
    try {
      const response = await fetch("/api/templates/upload", {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as {
        ok: boolean;
        data?: ParsedReportTemplate;
        error?: string;
      };

      if (!response.ok || !payload.ok || !payload.data) {
        setErrorMsg(payload.error ?? "Gagal mengunggah template.");
        return;
      }

      const uploaded = payload.data;
      setTemplates((prev) => [uploaded, ...prev]);
      setDraftMappings((prev) => ({
        ...prev,
        [uploaded.id]: uploaded.mapping,
      }));
      setSelectedFile(null);
      setTemplateName("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setSuccessMsg(
        uploaded.mapping.mode === "placeholder"
          ? `Template "${uploaded.name}" berhasil diunggah. Periksa daftar penanda yang terdeteksi lalu klik Setujui Template.`
          : `Template "${uploaded.name}" berhasil diunggah. Tinjau saran pemetaan kolom di bawah lalu klik Setujui Pemetaan & Template.`,
      );

      startTransition(() => {
        router.refresh();
      });
    } catch {
      setErrorMsg("Terjadi gangguan jaringan saat mengunggah template.");
    } finally {
      setIsUploading(false);
    }
  }

  function handleColumnFieldChange(
    templateId: string,
    columnIndex: number,
    nextField: string,
  ) {
    setDraftMappings((prev) => {
      const current = prev[templateId];
      if (!current) return prev;

      const updatedColumns = current.columns.map((col, idx) =>
        idx === columnIndex
          ? {
              ...col,
              field: nextField ? (nextField as TemplateField) : null,
            }
          : col,
      );

      return {
        ...prev,
        [templateId]: {
          ...current,
          columns: updatedColumns,
        },
      };
    });
  }

  async function handleApproveTemplate(template: ParsedReportTemplate) {
    setErrorMsg(null);
    setSuccessMsg(null);

    const mappingToSave = draftMappings[template.id] ?? template.mapping;

    if (
      mappingToSave.mode === "header" &&
      mappingToSave.columns.every((col) => col.field === null)
    ) {
      setErrorMsg(
        "Minimal satu kolom header harus dipetakan sebelum template disetujui.",
      );
      return;
    }

    setApprovingId(template.id);
    try {
      const res = await approveTemplateMappingAction({
        templateId: template.id,
        mapping: mappingToSave,
      });

      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? "Gagal menyetujui template.");
        return;
      }

      const updated = res.data;
      setTemplates((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setDraftMappings((prev) => ({
        ...prev,
        [updated.id]: updated.mapping,
      }));
      setSuccessMsg(
        `Template "${updated.name}" telah disetujui dan siap dipakai di halaman Laporan.`,
      );

      startTransition(() => {
        router.refresh();
      });
    } catch {
      setErrorMsg("Gagal menyimpan persetujuan template.");
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <div className="space-y-6">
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

      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{successMsg}</span>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Unggah Template Excel (.xlsx)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Maksimal ukuran file 2 MB. Bisa memakai penanda{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-foreground">
                {"{{field}}"}
              </code>{" "}
              atau baris header kolom biasa untuk dipetakan.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-warning-bg px-3.5 py-2.5 text-xs text-warning">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>Catatan:</strong> Makro, pivot table, dan grafik mungkin tidak terbawa.
          </p>
        </div>

        <form
          onSubmit={handleUpload}
          className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div>
            <label
              htmlFor="template-file"
              className="block text-xs font-medium text-slate-700"
            >
              File Template (.xlsx, maks 2 MB)
            </label>
            <input
              ref={fileInputRef}
              id="template-file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFileChange}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-foreground file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-slate-200 focus-visible:outline-2 focus-visible:outline-primary"
            />
          </div>

          <div>
            <label
              htmlFor="template-name"
              className="block text-xs font-medium text-slate-700"
            >
              Nama Template
            </label>
            <input
              id="template-name"
              type="text"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Contoh: Rekap Bulanan Operasional"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isUploading || isRefreshing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>
                {isUploading ? "Mengunggah & Memeriksa…" : "Unggah Template"}
              </span>
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">
            Daftar Template Perusahaan ({templates.length})
          </h2>
          {templates.some((t) => t.approved_by !== null) && (
            <Link
              href="/reports"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span>Buka Halaman Laporan</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {templates.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-surface px-5 py-10 text-center text-sm text-slate-600">
            Belum ada template perusahaan yang diunggah. Unggah file .xlsx di atas untuk mulai memetakan format laporan.
          </div>
        ) : (
          <div className="space-y-4">
            {templates.map((template) => {
              const currentMapping =
                draftMappings[template.id] ?? template.mapping;
              const isApproved = template.approved_by !== null;
              const isApprovingThis = approvingId === template.id;

              return (
                <article
                  key={template.id}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-surface"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileSpreadsheet
                          className="h-4 w-4 text-primary"
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-semibold text-foreground">
                          {template.name}
                        </h3>
                        <span
                          className={
                            isApproved
                              ? "inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-success"
                              : "inline-flex items-center gap-1 rounded-full border border-amber-200 bg-warning-bg px-2.5 py-0.5 text-xs font-medium text-warning"
                          }
                        >
                          {isApproved ? (
                            <>
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Disetujui</span>
                            </>
                          ) : (
                            <>
                              <Clock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Menunggu Persetujuan</span>
                            </>
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        Sheet:{" "}
                        <span className="font-medium text-foreground">
                          {currentMapping.sheetName}
                        </span>{" "}
                        · Mode:{" "}
                        <span className="font-medium text-foreground">
                          {currentMapping.mode === "placeholder"
                            ? "Penanda {{field}}"
                            : "Pemetaan Header Kolom"}
                        </span>{" "}
                        · Diunggah {formatDateTimeId(template.created_at)}
                        {isApproved && template.approved_at && (
                          <>
                            {" "}
                            · Disetujui {formatDateTimeId(template.approved_at)}
                          </>
                        )}
                      </p>
                    </div>

                    {isApproved && (
                      <Link
                        href="/reports"
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <span>Pakai di Laporan</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>

                  <div className="space-y-4 p-5">
                    {currentMapping.mode === "placeholder" ? (
                      <div className="space-y-3">
                        <div>
                          <p className="text-xs font-medium text-slate-700">
                            Penanda {"{{field}}"} yang terdeteksi
                          </p>
                          {currentMapping.detectedPlaceholders.length === 0 ? (
                            <p className="mt-1.5 text-xs text-slate-500">
                              Tidak ada penanda yang terdeteksi pada sheet ini.
                            </p>
                          ) : (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {currentMapping.detectedPlaceholders.map(
                                (placeholder) => {
                                  const label =
                                    TEMPLATE_FIELD_LABELS[
                                      placeholder as TemplateField
                                    ];
                                  return (
                                    <span
                                      key={placeholder}
                                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-foreground"
                                    >
                                      <code className="font-mono text-[11px] font-semibold text-primary">
                                        {`{{${placeholder}}}`}
                                      </code>
                                      {label && (
                                        <span className="text-slate-600">
                                          · {label}
                                        </span>
                                      )}
                                    </span>
                                  );
                                },
                              )}
                            </div>
                          )}
                        </div>

                        {!isApproved && (
                          <div className="pt-1">
                            <button
                              type="button"
                              disabled={isApprovingThis || isRefreshing}
                              onClick={() => handleApproveTemplate(template)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <CheckCircle2
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              <span>
                                {isApprovingThis
                                  ? "Menyetujui…"
                                  : "Setujui Template"}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <p className="text-xs text-slate-600">
                          Periksa saran pemetaan kolom di bawah. Pilih{" "}
                          <span className="font-medium text-foreground">
                            Abaikan (tidak dipetakan)
                          </span>{" "}
                          untuk kolom yang tidak perlu diisi.
                        </p>

                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full border-collapse text-left text-sm">
                            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                              <tr>
                                <th className="px-4 py-2.5">Header Kolom</th>
                                <th className="px-4 py-2.5">
                                  Dipetakan ke Field Laporan
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {currentMapping.columns.map((col, idx) => {
                                const selectId = `map-${template.id}-${idx}`;
                                return (
                                  <tr
                                    key={`${col.header}-${idx}`}
                                    className="hover:bg-slate-50/70"
                                  >
                                    <td className="px-4 py-2.5">
                                      <p className="font-medium text-foreground">
                                        {col.header}
                                      </p>
                                      {typeof col.colIndex === "number" && (
                                        <p className="text-xs text-slate-500">
                                          Kolom ke-{col.colIndex}
                                        </p>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <label
                                        htmlFor={selectId}
                                        className="sr-only"
                                      >
                                        Pemetaan untuk kolom {col.header}
                                      </label>
                                      <select
                                        id={selectId}
                                        value={col.field ?? ""}
                                        onChange={(e) =>
                                          handleColumnFieldChange(
                                            template.id,
                                            idx,
                                            e.target.value,
                                          )
                                        }
                                        className="w-full max-w-md rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                                      >
                                        <option value="">
                                          Abaikan (tidak dipetakan)
                                        </option>
                                        {ALL_TEMPLATE_FIELDS.map((field) => (
                                          <option key={field} value={field}>
                                            {TEMPLATE_FIELD_LABELS[field]} (
                                            {field})
                                          </option>
                                        ))}
                                      </select>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            disabled={isApprovingThis || isRefreshing}
                            onClick={() => handleApproveTemplate(template)}
                            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <CheckCircle2
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            <span>
                              {isApprovingThis
                                ? "Menyimpan…"
                                : isApproved
                                  ? "Simpan & Setujui Perubahan"
                                  : "Setujui Pemetaan & Template"}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

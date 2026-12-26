"use client";

import { useState, useTransition } from "react";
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
import { toast } from "sonner";
import { approveTemplateMappingAction } from "@/app/actions/m5-actions";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

  const [templates, setTemplates] =
    useState<ParsedReportTemplate[]>(initialTemplates);
  const [draftMappings, setDraftMappings] = useState<
    Record<string, TemplateMapping>
  >(() => buildInitialDraftMappings(initialTemplates));

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [confirmTemplate, setConfirmTemplate] =
    useState<ParsedReportTemplate | null>(null);
  const [isRefreshing, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleFileSelect(file: File | null) {
    setErrorMsg(null);
    setSelectedFile(file);

    if (file && templateName.trim().length === 0) {
      setTemplateName(file.name.replace(/\.xlsx$/i, ""));
    }
  }

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedFile) {
      const msg = "Pilih file template berformat .xlsx terlebih dahulu.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (!selectedFile.name.toLowerCase().endsWith(".xlsx")) {
      const msg =
        "Hanya file Excel (.xlsx) yang didukung untuk template perusahaan.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (selectedFile.size > MAX_TEMPLATE_FILE_BYTES) {
      const msg = "Ukuran file template melebihi batas maksimal 2 MB.";
      setErrorMsg(msg);
      toast.error(msg);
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
        const msg = payload.error ?? "Gagal mengunggah template.";
        setErrorMsg(msg);
        toast.error(msg);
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

      toast.success(
        uploaded.mapping.mode === "placeholder"
          ? `Template "${uploaded.name}" berhasil diunggah. Periksa penanda lalu setujui template.`
          : `Template "${uploaded.name}" berhasil diunggah. Tinjau pemetaan kolom lalu setujui template.`,
      );

      startTransition(() => {
        router.refresh();
      });
    } catch {
      const msg = "Terjadi gangguan jaringan saat mengunggah template.";
      setErrorMsg(msg);
      toast.error(msg);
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

  function requestApproveTemplate(template: ParsedReportTemplate) {
    setErrorMsg(null);
    const mappingToSave = draftMappings[template.id] ?? template.mapping;

    if (
      mappingToSave.mode === "header" &&
      mappingToSave.columns.every((col) => col.field === null)
    ) {
      const msg =
        "Minimal satu kolom header harus dipetakan sebelum template disetujui.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setConfirmTemplate(template);
  }

  async function handleApproveTemplate(template: ParsedReportTemplate) {
    setErrorMsg(null);
    const mappingToSave = draftMappings[template.id] ?? template.mapping;

    setApprovingId(template.id);
    try {
      const res = await approveTemplateMappingAction({
        templateId: template.id,
        mapping: mappingToSave,
      });

      if (!res.ok || !res.data) {
        const msg = res.error ?? "Gagal menyetujui template.";
        setErrorMsg(msg);
        setConfirmTemplate(null);
        toast.error(msg);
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
      setConfirmTemplate(null);
      toast.success(
        `Template "${updated.name}" telah disetujui dan siap dipakai di halaman Laporan.`,
      );

      startTransition(() => {
        router.refresh();
      });
    } catch {
      const msg = "Gagal menyimpan persetujuan template.";
      setErrorMsg(msg);
      setConfirmTemplate(null);
      toast.error(msg);
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMsg && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      <Card className="gap-4 py-5">
        <CardHeader className="pb-0">
          <CardTitle className="text-base">Unggah Template Excel (.xlsx)</CardTitle>
          <CardDescription>
            Maksimal ukuran file 2 MB. Bisa memakai penanda{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
              {"{{field}}"}
            </code>{" "}
            atau baris header kolom biasa untuk dipetakan.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <Alert className="border-amber-200 bg-warning-bg/50">
            <Info className="size-4 text-warning" aria-hidden="true" />
            <AlertDescription className="text-xs text-foreground">
              <span>
                <strong>Catatan:</strong> Makro, pivot table, dan grafik mungkin tidak terbawa saat ekspor.
              </span>
            </AlertDescription>
          </Alert>

          <form onSubmit={handleUpload} className="flex flex-col gap-4">
            <FileDropzone
              id="template-file"
              accept=".xlsx"
              label="Seret & lepas berkas Excel (.xlsx) di sini, atau klik untuk memilih"
              helperText="Format .xlsx maksimal 2 MB"
              selectedFileName={selectedFile?.name ?? null}
              disabled={isUploading || isRefreshing}
              onFileSelect={handleFileSelect}
            />

            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="template-name" className="text-xs">
                  Nama Template
                </Label>
                <Input
                  id="template-name"
                  type="text"
                  value={templateName}
                  disabled={isUploading || isRefreshing}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="Contoh: Rekap Bulanan Operasional"
                />
              </div>

              <Button
                type="submit"
                disabled={isUploading || isRefreshing}
                className="w-full sm:w-auto"
              >
                <Upload className="size-4" aria-hidden="true" />
                <span>
                  {isUploading ? "Mengunggah & Memeriksa…" : "Unggah Template"}
                </span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">
            Daftar Template Perusahaan ({templates.length})
          </h2>
          {templates.some((t) => t.approved_by !== null) && (
            <Button variant="link" size="sm" asChild className="h-auto px-0">
              <Link href="/reports">
                <span>Buka Halaman Laporan</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>

        {templates.length === 0 ? (
          <EmptyState
            Icon={FileSpreadsheet}
            title="Belum ada template perusahaan"
            description="Unggah file .xlsx di atas untuk mulai memetakan format laporan perusahaan."
          />
        ) : (
          <div className="flex flex-col gap-4">
            {templates.map((template) => {
              const currentMapping =
                draftMappings[template.id] ?? template.mapping;
              const isApproved = template.approved_by !== null;
              const isApprovingThis = approvingId === template.id;

              return (
                <Card key={template.id} className="gap-0 overflow-hidden py-0">
                  <CardHeader className="border-b border-border bg-muted/35 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileSpreadsheet
                            className="size-4 text-primary"
                            aria-hidden="true"
                          />
                          <CardTitle className="text-sm">
                            {template.name}
                          </CardTitle>
                          {isApproved ? (
                            <Badge className="border-emerald-200 bg-success-bg text-success">
                              <CheckCircle2
                                className="size-3"
                                aria-hidden="true"
                              />
                              <span>Disetujui</span>
                            </Badge>
                          ) : (
                            <Badge className="border-amber-200 bg-warning-bg text-warning">
                              <Clock className="size-3" aria-hidden="true" />
                              <span>Menunggu Persetujuan</span>
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="text-xs">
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
                            <> · Disetujui {formatDateTimeId(template.approved_at)}</>
                          )}
                        </CardDescription>
                      </div>

                      {isApproved && (
                        <Button variant="outline" size="sm" asChild>
                          <Link href="/reports">
                            <span>Pakai di Laporan</span>
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Link>
                        </Button>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-4 py-5">
                    {currentMapping.mode === "placeholder" ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-col gap-2">
                          <p className="text-xs font-medium text-foreground">
                            Penanda {"{{field}}"} yang terdeteksi
                          </p>
                          {currentMapping.detectedPlaceholders.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              Tidak ada penanda yang terdeteksi pada sheet ini.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {currentMapping.detectedPlaceholders.map(
                                (placeholder) => {
                                  const label =
                                    TEMPLATE_FIELD_LABELS[
                                      placeholder as TemplateField
                                    ];
                                  return (
                                    <Badge
                                      key={placeholder}
                                      variant="secondary"
                                      className="gap-1.5 rounded-md border border-border px-2.5 py-1 font-normal"
                                    >
                                      <code className="font-mono text-[11px] font-semibold text-primary">
                                        {`{{${placeholder}}}`}
                                      </code>
                                      {label && (
                                        <span className="text-muted-foreground">
                                          · {label}
                                        </span>
                                      )}
                                    </Badge>
                                  );
                                },
                              )}
                            </div>
                          )}
                        </div>

                        {!isApproved && (
                          <div>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isApprovingThis || isRefreshing}
                              onClick={() => requestApproveTemplate(template)}
                            >
                              <CheckCircle2
                                className="size-4"
                                aria-hidden="true"
                              />
                              <span>
                                {isApprovingThis
                                  ? "Menyetujui…"
                                  : "Setujui Template"}
                              </span>
                            </Button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4">
                        <p className="text-xs text-muted-foreground">
                          Periksa saran pemetaan kolom di bawah. Pilih{" "}
                          <span className="font-medium text-foreground">
                            Abaikan (tidak dipetakan)
                          </span>{" "}
                          untuk kolom yang tidak perlu diisi.
                        </p>

                        <div className="overflow-hidden rounded-lg border border-border">
                          <Table>
                            <TableHeader className="bg-muted/40">
                              <TableRow>
                                <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                                  Header Kolom
                                </TableHead>
                                <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                                  Dipetakan ke Field Laporan
                                </TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {currentMapping.columns.map((col, idx) => {
                                const selectId = `map-${template.id}-${idx}`;
                                return (
                                  <TableRow key={`${col.header}-${idx}`}>
                                    <TableCell className="whitespace-normal px-4 py-3">
                                      <p className="font-medium text-foreground">
                                        {col.header}
                                      </p>
                                      {typeof col.colIndex === "number" && (
                                        <p className="text-xs text-muted-foreground">
                                          Kolom ke-{col.colIndex}
                                        </p>
                                      )}
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                      <Label
                                        htmlFor={selectId}
                                        className="sr-only"
                                      >
                                        Pemetaan untuk kolom {col.header}
                                      </Label>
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
                                        className="h-9 w-full max-w-md rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            type="button"
                            size="sm"
                            disabled={isApprovingThis || isRefreshing}
                            onClick={() => requestApproveTemplate(template)}
                          >
                            <CheckCircle2
                              className="size-4"
                              aria-hidden="true"
                            />
                            <span>
                              {isApprovingThis
                                ? "Menyimpan…"
                                : isApproved
                                  ? "Simpan & Setujui Perubahan"
                                  : "Setujui Pemetaan & Template"}
                            </span>
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmTemplate !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTemplate(null);
        }}
        title={
          confirmTemplate?.approved_by !== null
            ? "Simpan & Setujui Perubahan Template?"
            : "Setujui Template Laporan?"
        }
        description={
          confirmTemplate
            ? `Template "${confirmTemplate.name}" akan disetujui dan langsung tersedia di halaman Laporan.`
            : ""
        }
        confirmLabel={
          confirmTemplate?.approved_by !== null
            ? "Simpan & Setujui"
            : "Ya, Setujui Template"
        }
        cancelLabel="Batal"
        isPending={approvingId !== null}
        onConfirm={() => {
          if (confirmTemplate) {
            void handleApproveTemplate(confirmTemplate);
          }
        }}
      />
    </div>
  );
}

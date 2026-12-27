import Link from "next/link";
import { Filter, History, X } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { escalateStaleClarifications } from "@/db/audit-service";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import { formatDateTimeId } from "@/lib/format";
import { AUDIT_ACTION_LABELS as ACTION_LABELS } from "@/lib/labels";

interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_type: "member" | "staff" | "system";
  action: string;
  entity_type: string;
  entity_id: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  created_at: string;
}

const ENTITY_TYPE_LABELS: Record<string, string> = {
  receipt: "Nota",
  budget: "Anggaran",
  invoice: "Invoice",
  period: "Periode",
  report_template: "Template Laporan",
  organization: "Pengaturan",
};

function getActionBadgeClass(action: string): string {
  if (
    action.includes("approve") ||
    action === "confirm_reconciliation_match" ||
    action === "extract_complete"
  ) {
    return "border-emerald-200 bg-success-bg text-success";
  }
  if (
    action.includes("reject") ||
    action === "extraction_failed" ||
    action === "close_period"
  ) {
    return "border-red-200 bg-danger-bg text-danger";
  }
  if (
    action.includes("escalate") ||
    action.includes("revision") ||
    action === "request_retake" ||
    action === "unmatch_reconciliation"
  ) {
    return "border-amber-200 bg-warning-bg text-warning";
  }
  return "border-border bg-secondary text-secondary-foreground";
}

function readSingleParam(
  params: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const val = params[key];
  if (Array.isArray(val)) return (val[0] ?? "").trim();
  return (val ?? "").trim();
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const auth = await requireMember();
  const supabase = await createServerSupabaseClient();
  const resolvedParams = await searchParams;

  await escalateStaleClarifications(supabase, auth.organization.id);

  const entityTypeFilter = readSingleParam(resolvedParams, "entityType");
  const actionFilter = readSingleParam(resolvedParams, "action");

  let logsQuery = supabase
    .from("audit_logs")
    .select(
      "id, actor_id, actor_type, action, entity_type, entity_id, before, after, reason, created_at",
    )
    .eq("org_id", auth.organization.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (entityTypeFilter) {
    logsQuery = logsQuery.eq("entity_type", entityTypeFilter);
  }
  if (actionFilter) {
    logsQuery = logsQuery.eq("action", actionFilter);
  }

  const [logsRes, membersRes, staffRes, pendingReviewRes] = await Promise.all([
    logsQuery,
    supabase
      .from("members")
      .select("user_id, full_name")
      .eq("org_id", auth.organization.id),
    supabase
      .from("staff")
      .select("id, name")
      .eq("org_id", auth.organization.id),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .eq("org_id", auth.organization.id)
      .in("status", ["needs_review", "failed"]),
  ]);

  const logs = (logsRes.data ?? []) as AuditLogRow[];
  const members = (membersRes.data ?? []) as Array<{
    user_id: string;
    full_name: string;
  }>;
  const staffList = (staffRes.data ?? []) as Array<{
    id: string;
    name: string;
  }>;
  const pendingReviewCount = pendingReviewRes.count ?? 0;

  const memberNameMap = new Map<string, string>();
  for (const m of members) {
    memberNameMap.set(m.user_id, m.full_name);
  }

  const staffNameMap = new Map<string, string>();
  for (const s of staffList) {
    staffNameMap.set(s.id, s.name);
  }

  const hasActiveFilters = Boolean(entityTypeFilter || actionFilter);

  const entityOptions = Array.from(
    new Set([
      ...Object.keys(ENTITY_TYPE_LABELS),
      ...logs.map((l) => l.entity_type),
    ]),
  );

  const actionOptions = Array.from(
    new Set([...Object.keys(ACTION_LABELS), ...logs.map((l) => l.action)]),
  );

  return (
    <DashboardShell
      auth={auth}
      activeNav="audit"
      pendingReviewCount={pendingReviewCount}
    >
      <PageHeader
        title="Jejak Audit"
        description="Catatan perubahan dan keputusan yang bersifat baca-saja (tidak dapat diubah atau dihapus). Menampilkan maksimal 100 aktivitas terbaru."
        actions={
          <Badge variant="secondary" className="tabular-nums">
            {logs.length} catatan ditampilkan
          </Badge>
        }
      />

      <Card className="py-4">
        <CardContent>
          <form
            method="GET"
            action="/audit"
            className="grid gap-3 sm:grid-cols-3"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-entity-type" className="text-xs">
                Jenis Entitas
              </Label>
              <select
                id="audit-entity-type"
                name="entityType"
                defaultValue={entityTypeFilter}
                className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">Semua entitas</option>
                {entityOptions.map((typeKey) => (
                  <option key={typeKey} value={typeKey}>
                    {ENTITY_TYPE_LABELS[typeKey] ?? typeKey}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-action" className="text-xs">
                Aksi
              </Label>
              <select
                id="audit-action"
                name="action"
                defaultValue={actionFilter}
                className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">Semua aksi</option>
                {actionOptions.map((actionKey) => (
                  <option key={actionKey} value={actionKey}>
                    {ACTION_LABELS[actionKey] ?? actionKey}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-2">
              <Button type="submit" className="flex-1">
                <Filter className="size-4" aria-hidden="true" />
                <span>Terapkan</span>
              </Button>
              {hasActiveFilters && (
                <Button variant="outline" size="icon" asChild>
                  <Link href="/audit" aria-label="Hapus filter jejak audit">
                    <X className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {logs.length === 0 ? (
            <EmptyState
              Icon={History}
              title={
                hasActiveFilters
                  ? "Tidak ada catatan audit yang cocok dengan filter"
                  : "Belum ada catatan jejak audit"
              }
              description={
                hasActiveFilters
                  ? "Ubah pilihan jenis entitas atau aksi untuk melihat catatan aktivitas lainnya."
                  : "Setiap persetujuan, koreksi, dan perubahan pengaturan akan tercatat otomatis di sini."
              }
              action={
                hasActiveFilters ? (
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/audit">Reset filter</Link>
                  </Button>
                ) : undefined
              }
              className="rounded-none border-0 py-14"
            />
          ) : (
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Waktu
                  </TableHead>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Pelaku
                  </TableHead>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Aksi
                  </TableHead>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Entitas
                  </TableHead>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Alasan
                  </TableHead>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Perubahan
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => {
                  const actorLabel =
                    log.actor_type === "system"
                      ? "Sistem"
                      : log.actor_type === "staff"
                        ? (log.actor_id
                            ? staffNameMap.get(log.actor_id)
                            : null) ?? "Staf"
                        : (log.actor_id
                            ? memberNameMap.get(log.actor_id)
                            : null) ?? "Pengguna";

                  const entityLabel =
                    ENTITY_TYPE_LABELS[log.entity_type] ?? log.entity_type;
                  const shortEntityId = log.entity_id.slice(0, 8);
                  const hasPayload =
                    log.before !== null || log.after !== null;

                  return (
                    <TableRow key={log.id} className="align-top">
                      <TableCell className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                        {formatDateTimeId(log.created_at)}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs font-medium text-foreground">
                        {actorLabel}
                      </TableCell>
                      <TableCell className="whitespace-normal px-4 py-3 text-xs">
                        <div className="flex flex-col gap-1">
                          <Badge className={getActionBadgeClass(log.action)}>
                            {ACTION_LABELS[log.action] ?? log.action}
                          </Badge>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {log.action}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline">{entityLabel}</Badge>
                          {log.entity_type === "receipt" ? (
                            <Link
                              href={`/receipts/${log.entity_id}`}
                              className="font-mono text-[11px] font-medium text-primary hover:underline"
                            >
                              #{shortEntityId}
                            </Link>
                          ) : (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              #{shortEntityId}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-xs whitespace-normal px-4 py-3 text-xs text-foreground/85">
                        {log.reason ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-normal px-4 py-3 text-xs">
                        {hasPayload ? (
                          <details className="max-w-sm">
                            <summary className="cursor-pointer font-medium text-primary hover:underline">
                              Lihat detail
                            </summary>
                            <div className="mt-2 flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-[11px]">
                              {log.before !== null && (
                                <div className="flex flex-col gap-0.5">
                                  <p className="font-semibold text-muted-foreground">
                                    Sebelum
                                  </p>
                                  <pre className="overflow-x-auto font-mono text-foreground/85">
                                    {JSON.stringify(log.before, null, 2)}
                                  </pre>
                                </div>
                              )}
                              {log.after !== null && (
                                <div className="flex flex-col gap-0.5">
                                  <p className="font-semibold text-muted-foreground">
                                    Sesudah
                                  </p>
                                  <pre className="overflow-x-auto font-mono text-foreground/85">
                                    {JSON.stringify(log.after, null, 2)}
                                  </pre>
                                </div>
                              )}
                            </div>
                          </details>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </DashboardShell>
  );
}

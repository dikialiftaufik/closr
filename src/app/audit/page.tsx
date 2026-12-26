import Link from "next/link";
import { Filter, History, X } from "lucide-react";
import { DashboardShell } from "@/components/dashboard-shell";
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
      .eq("status", "needs_review"),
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Jejak Audit
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Catatan perubahan dan keputusan yang bersifat baca-saja (tidak dapat
            diubah atau dihapus). Menampilkan maksimal 100 aktivitas terbaru.
          </p>
        </div>
        <p className="text-xs font-medium tabular-nums text-slate-600">
          {logs.length} catatan ditampilkan
        </p>
      </div>

      <section
        aria-label="Filter jejak audit"
        className="rounded-xl border border-slate-200 bg-surface p-4 sm:p-5"
      >
        <form
          method="GET"
          action="/audit"
          className="grid gap-3 sm:grid-cols-3"
        >
          <div>
            <label
              htmlFor="audit-entity-type"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Jenis Entitas
            </label>
            <select
              id="audit-entity-type"
              name="entityType"
              defaultValue={entityTypeFilter}
              className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
            >
              <option value="">Semua entitas</option>
              {entityOptions.map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {ENTITY_TYPE_LABELS[typeKey] ?? typeKey}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="audit-action"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Aksi
            </label>
            <select
              id="audit-action"
              name="action"
              defaultValue={actionFilter}
              className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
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
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              <span>Terapkan</span>
            </button>
            {hasActiveFilters && (
              <Link
                href="/audit"
                aria-label="Hapus filter jejak audit"
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-surface p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </form>
      </section>

      <section
        aria-label="Tabel jejak audit"
        className="overflow-hidden rounded-xl border border-slate-200 bg-surface"
      >
        {logs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <History
              className="mx-auto h-9 w-9 text-slate-400"
              aria-hidden="true"
            />
            <p className="mt-3 text-base font-medium text-foreground">
              {hasActiveFilters
                ? "Tidak ada catatan audit yang cocok dengan filter."
                : "Belum ada catatan jejak audit."}
            </p>
            {hasActiveFilters && (
              <div className="mt-3">
                <Link
                  href="/audit"
                  className="inline-flex items-center rounded-lg border border-slate-300 bg-surface px-3.5 py-1.5 text-sm font-medium text-foreground hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Reset filter
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pelaku</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-4 py-3">Alasan</th>
                  <th className="px-4 py-3">Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 align-top">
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
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs tabular-nums text-slate-700">
                        {formatDateTimeId(log.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-foreground">
                        {actorLabel}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-medium text-foreground">
                          {ACTION_LABELS[log.action] ?? log.action}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-slate-500">
                          {log.action}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        {log.entity_type === "receipt" ? (
                          <Link
                            href={`/receipts/${log.entity_id}`}
                            className="font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            {entityLabel} #{shortEntityId}
                          </Link>
                        ) : (
                          <span className="text-slate-700">
                            {entityLabel}{" "}
                            <span className="font-mono text-[11px] text-slate-500">
                              #{shortEntityId}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-slate-700">
                        {log.reason ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {hasPayload ? (
                          <details className="max-w-sm">
                            <summary className="cursor-pointer font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                              Lihat detail
                            </summary>
                            <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                              {log.before !== null && (
                                <div>
                                  <p className="font-semibold text-slate-600">
                                    Sebelum
                                  </p>
                                  <pre className="mt-0.5 overflow-x-auto font-mono text-slate-700">
                                    {JSON.stringify(log.before, null, 2)}
                                  </pre>
                                </div>
                              )}
                              {log.after !== null && (
                                <div>
                                  <p className="font-semibold text-slate-600">
                                    Sesudah
                                  </p>
                                  <pre className="mt-0.5 overflow-x-auto font-mono text-slate-700">
                                    {JSON.stringify(log.after, null, 2)}
                                  </pre>
                                </div>
                              )}
                            </div>
                          </details>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}

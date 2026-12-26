import { Building2, LogOut, ReceiptText, ShieldCheck, Users, Wallet } from "lucide-react";
import { requireMember } from "@/db/auth";
import { createServerSupabaseClient } from "@/db/supabase-server";
import type { ReceiptFlag, ReceiptStatus } from "@/db/types";
import { signOutAction } from "@/app/login/actions";
import { FlagBadge } from "@/components/flag-badge";
import { formatDateId, formatRupiah } from "@/lib/format";

const ROLE_LABELS = {
  owner: "Pemilik Usaha",
  finance: "Admin Keuangan",
} as const;

const STATUS_LABELS: Record<ReceiptStatus, string> = {
  received: "Diterima",
  extracting: "Sedang dibaca",
  auto_recorded: "Tercatat otomatis",
  needs_clarification: "Perlu klarifikasi",
  needs_review: "Menunggu tinjauan",
  approved: "Disetujui",
  rejected: "Ditolak",
  revision_requested: "Perlu revisi",
  failed: "Gagal diproses",
};

interface ReceiptRowView {
  id: string;
  receipt_number: string | null;
  doc_date: string | null;
  total_amount: number | null;
  category: string | null;
  status: ReceiptStatus;
  flag: ReceiptFlag;
  cost_centers: { code: string; name: string } | null;
  vendors: { name: string } | null;
}

export default async function HomePage() {
  const { member, organization, email } = await requireMember();
  const supabase = await createServerSupabaseClient();

  const [costCentersRes, budgetsRes, staffRes, receiptsRes] = await Promise.all([
    supabase
      .from("cost_centers")
      .select("id", { count: "exact", head: true })
      .eq("org_id", organization.id),
    supabase
      .from("budgets")
      .select("id", { count: "exact", head: true })
      .eq("org_id", organization.id),
    supabase
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("org_id", organization.id),
    supabase
      .from("receipts")
      .select(
        "id, receipt_number, doc_date, total_amount, category, status, flag, cost_centers(code, name), vendors(name)",
      )
      .eq("org_id", organization.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const receipts = (receiptsRes.data ?? []) as unknown as ReceiptRowView[];
  const redCount = receipts.filter((item) => item.flag === "red").length;
  const yellowCount = receipts.filter((item) => item.flag === "yellow").length;
  const greenCount = receipts.filter((item) => item.flag === "green").length;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-base font-semibold text-foreground">Closr</p>
              <p className="flex items-center gap-1.5 text-xs text-slate-600">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{organization.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-medium text-foreground">{member.full_name}</p>
              <p className="text-xs text-slate-600">
                {ROLE_LABELS[member.role]} · {email}
              </p>
            </div>
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Ringkasan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau nota masuk, tingkat risiko, dan anggaran {organization.name}.
          </p>
        </div>

        <section
          aria-label="Statistik perusahaan"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="rounded-xl border border-slate-200 bg-surface p-5">
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-xs font-medium">Nota Terbaru</span>
              <ReceiptText className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {receipts.length}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Risiko Tinggi {redCount} · Perlu Cek {yellowCount} · Aman {greenCount}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-surface p-5">
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-xs font-medium">Trip / Vila</span>
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {costCentersRes.count ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-600">Pusat biaya aktif</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-surface p-5">
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-xs font-medium">Pos Anggaran</span>
              <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {budgetsRes.count ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-600">Plafon per kategori</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-surface p-5">
            <div className="flex items-center justify-between text-slate-600">
              <span className="text-xs font-medium">Staf Lapangan</span>
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {staffRes.count ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-600">Akun chat terdaftar</p>
          </div>
        </section>

        <section
          aria-label="Daftar nota terbaru"
          className="overflow-hidden rounded-xl border border-slate-200 bg-surface"
        >
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-foreground">
              Nota Terbaru
            </h2>
          </div>

          {receipts.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-600">
              Belum ada nota masuk. Kirim foto nota pertama lewat chat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="px-5 py-3">Tanggal</th>
                    <th className="px-5 py-3">Vendor</th>
                    <th className="px-5 py-3">Trip / Vila</th>
                    <th className="px-5 py-3">Tingkat Risiko</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {receipts.map((receipt) => (
                    <tr key={receipt.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-5 py-3 text-slate-700">
                        {receipt.doc_date ? formatDateId(receipt.doc_date) : "—"}
                      </td>
                      <td className="px-5 py-3 font-medium text-foreground">
                        {receipt.vendors?.name ?? "Belum terbaca"}
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {receipt.cost_centers?.code ?? "—"}
                      </td>
                      <td className="px-5 py-3">
                        <FlagBadge flag={receipt.flag} />
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {STATUS_LABELS[receipt.status]}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums text-foreground">
                        {receipt.total_amount !== null
                          ? formatRupiah(receipt.total_amount)
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

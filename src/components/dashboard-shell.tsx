import Link from "next/link";
import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  CheckSquare,
  ClipboardCheck,
  FileSpreadsheet,
  FileUp,
  History,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { signOutAction } from "@/app/login/actions";
import type { AuthenticatedContext } from "@/db/auth";
import { cn } from "@/lib/utils";

const ROLE_LABELS = {
  owner: "Pemilik Usaha",
  finance: "Admin Keuangan",
} as const;

type NavKey =
  | "home"
  | "review"
  | "receipts"
  | "budgets"
  | "invoices"
  | "reconciliation"
  | "closing"
  | "reports"
  | "templates"
  | "audit"
  | "settings";

const NAV_ITEMS: Array<{
  key: NavKey;
  href: string;
  label: string;
  Icon: typeof LayoutDashboard;
}> = [
  { key: "home", href: "/", label: "Ringkasan", Icon: LayoutDashboard },
  { key: "review", href: "/review", label: "Antrean", Icon: ClipboardCheck },
  { key: "receipts", href: "/receipts", label: "Daftar Nota", Icon: ReceiptText },
  { key: "budgets", href: "/budgets", label: "Anggaran", Icon: Wallet },
  { key: "invoices", href: "/invoices", label: "Pendapatan", Icon: FileSpreadsheet },
  { key: "reconciliation", href: "/reconciliation", label: "Rekonsiliasi", Icon: ArrowLeftRight },
  { key: "closing", href: "/closing", label: "Tutup Buku", Icon: CheckSquare },
  { key: "reports", href: "/reports", label: "Laporan", Icon: BarChart3 },
  { key: "templates", href: "/templates", label: "Template", Icon: FileUp },
  { key: "audit", href: "/audit", label: "Jejak Audit", Icon: History },
  { key: "settings", href: "/settings", label: "Pengaturan", Icon: Settings },
];

interface DashboardShellProps {
  auth: AuthenticatedContext;
  activeNav: NavKey;
  pendingReviewCount?: number;
  children: React.ReactNode;
}

export function DashboardShell({
  auth,
  activeNav,
  pendingReviewCount,
  children,
}: DashboardShellProps) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              aria-label="Beranda Closr"
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </Link>
            <div>
              <p className="text-base font-semibold leading-tight text-foreground">
                Closr
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-600">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{auth.organization.name}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight text-foreground">
                {auth.member.full_name}
              </p>
              <p className="text-xs text-slate-600">
                {ROLE_LABELS[auth.member.role]} · {auth.email}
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

        <nav
          aria-label="Navigasi utama"
          className="border-t border-slate-100 bg-surface"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 sm:px-6">
            {NAV_ITEMS.map(({ key, href, label, Icon }) => {
              const isActive = activeNav === key;
              return (
                <Link
                  key={key}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary",
                    isActive
                      ? "border-primary text-primary"
                      : "border-transparent text-slate-600 hover:border-slate-300 hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                  {key === "review" &&
                    typeof pendingReviewCount === "number" &&
                    pendingReviewCount > 0 && (
                      <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white">
                        {pendingReviewCount}
                      </span>
                    )}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}

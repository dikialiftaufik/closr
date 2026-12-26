import {
  ArrowLeftRight,
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  FileSpreadsheet,
  FileUp,
  History,
  LayoutDashboard,
  ReceiptText,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavKey =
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

export interface NavItemConfig {
  key: NavKey;
  href: string;
  label: string;
  description: string;
  Icon: LucideIcon;
}

export interface NavGroupConfig {
  id: string;
  label: string;
  items: NavItemConfig[];
}

export const NAV_GROUPS: NavGroupConfig[] = [
  {
    id: "main",
    label: "Utama",
    items: [
      {
        key: "home",
        href: "/",
        label: "Ringkasan",
        description: "Pantau antrean, anggaran, dan nota terbaru",
        Icon: LayoutDashboard,
      },
      {
        key: "review",
        href: "/review",
        label: "Antrean Tinjauan",
        description: "Putuskan nota berisiko tinggi dan perlu cek",
        Icon: ClipboardCheck,
      },
    ],
  },
  {
    id: "operations",
    label: "Operasional",
    items: [
      {
        key: "receipts",
        href: "/receipts",
        label: "Daftar Nota",
        description: "Cari, filter, dan periksa seluruh nota masuk",
        Icon: ReceiptText,
      },
      {
        key: "budgets",
        href: "/budgets",
        label: "Anggaran",
        description: "Plafon, terpakai, tertahan, dan sisa per trip/vila",
        Icon: Wallet,
      },
      {
        key: "invoices",
        href: "/invoices",
        label: "Pendapatan",
        description: "Catat, setujui, dan unduh PDF invoice klien",
        Icon: FileSpreadsheet,
      },
    ],
  },
  {
    id: "closing",
    label: "Tutup Buku",
    items: [
      {
        key: "reconciliation",
        href: "/reconciliation",
        label: "Rekonsiliasi",
        description: "Unggah mutasi CSV dan cocokkan transaksi",
        Icon: ArrowLeftRight,
      },
      {
        key: "closing",
        href: "/closing",
        label: "Tutup Buku",
        description: "Daftar periksa dan kunci periode bulanan",
        Icon: CheckSquare,
      },
      {
        key: "reports",
        href: "/reports",
        label: "Laporan",
        description: "Pratinjau dan unduh laporan Excel/CSV",
        Icon: BarChart3,
      },
      {
        key: "templates",
        href: "/templates",
        label: "Template",
        description: "Unggah dan setujui pemetaan template perusahaan",
        Icon: FileUp,
      },
    ],
  },
  {
    id: "system",
    label: "Sistem",
    items: [
      {
        key: "audit",
        href: "/audit",
        label: "Jejak Audit",
        description: "Riwayat perubahan dan keputusan baca-saja",
        Icon: History,
      },
      {
        key: "settings",
        href: "/settings",
        label: "Pengaturan",
        description: "Staf, trip/vila, harga acuan, COA, dan ambang",
        Icon: Settings,
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItemConfig[] = NAV_GROUPS.flatMap(
  (group) => group.items,
);

export const NAV_BY_KEY: Record<NavKey, NavItemConfig> = Object.fromEntries(
  ALL_NAV_ITEMS.map((item) => [item.key, item]),
) as Record<NavKey, NavItemConfig>;

import type { ReceiptStatus } from "@/db/types";
import { cn } from "@/lib/utils";

export const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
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

const STATUS_STYLES: Record<ReceiptStatus, string> = {
  received: "border-slate-200 bg-slate-100 text-slate-700",
  extracting: "border-blue-200 bg-blue-50 text-blue-800",
  auto_recorded: "border-green-200 bg-green-50 text-success",
  needs_clarification: "border-amber-200 bg-warning-bg text-warning",
  needs_review: "border-orange-200 bg-orange-50 text-orange-800",
  approved: "border-green-200 bg-green-50 text-success",
  rejected: "border-red-200 bg-red-50 text-danger",
  revision_requested: "border-amber-200 bg-warning-bg text-warning",
  failed: "border-red-200 bg-red-50 text-danger",
};

export function StatusBadge({
  status,
  className,
}: {
  status: ReceiptStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
        STATUS_STYLES[status],
        className,
      )}
    >
      {RECEIPT_STATUS_LABELS[status]}
    </span>
  );
}

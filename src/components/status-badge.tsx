import { Badge } from "@/components/ui/badge";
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
  received: "border-border bg-muted text-muted-foreground",
  extracting: "border-primary/20 bg-accent text-primary",
  auto_recorded: "border-success/25 bg-success-bg text-success",
  needs_clarification: "border-warning/25 bg-warning-bg text-warning",
  needs_review: "border-warning/30 bg-warning-bg text-warning",
  approved: "border-success/25 bg-success-bg text-success",
  rejected: "border-danger/25 bg-danger-bg text-danger",
  revision_requested: "border-warning/25 bg-warning-bg text-warning",
  failed: "border-danger/25 bg-danger-bg text-danger",
};

export function StatusBadge({
  status,
  className,
}: {
  status: ReceiptStatus;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        STATUS_STYLES[status],
        className,
      )}
    >
      {RECEIPT_STATUS_LABELS[status]}
    </Badge>
  );
}

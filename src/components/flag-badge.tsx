import { AlertTriangle, CheckCircle2, OctagonAlert } from "lucide-react";
import type { ReceiptFlag } from "@/db/types";
import { cn } from "@/lib/utils";

const FLAG_CONFIG: Record<
  ReceiptFlag,
  {
    label: string;
    className: string;
    Icon: typeof CheckCircle2;
  }
> = {
  green: {
    label: "Aman",
    className: "border-success/30 bg-green-50 text-success",
    Icon: CheckCircle2,
  },
  yellow: {
    label: "Perlu Cek",
    className: "border-warning/30 bg-warning-bg text-warning",
    Icon: AlertTriangle,
  },
  red: {
    label: "Risiko Tinggi",
    className: "border-danger/30 bg-red-50 text-danger",
    Icon: OctagonAlert,
  },
};

interface FlagBadgeProps {
  flag: ReceiptFlag;
  className?: string;
}

export function FlagBadge({ flag, className }: FlagBadgeProps) {
  const { label, className: toneClass, Icon } = FLAG_CONFIG[flag];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        toneClass,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

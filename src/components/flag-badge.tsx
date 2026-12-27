import { AlertTriangle, CheckCircle2, OctagonAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
    className: "border-success-border bg-success-bg text-success hover:bg-success-bg",
    Icon: CheckCircle2,
  },
  yellow: {
    label: "Perlu Cek",
    className: "border-warning-border bg-warning-bg text-warning hover:bg-warning-bg",
    Icon: AlertTriangle,
  },
  red: {
    label: "Risiko Tinggi",
    className: "border-danger-border bg-danger-bg text-danger hover:bg-danger-bg",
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
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        toneClass,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Badge>
  );
}

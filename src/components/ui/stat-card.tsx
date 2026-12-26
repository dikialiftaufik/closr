import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

type StatTone = "default" | "primary" | "success" | "warning" | "danger";

const ICON_TONE: Record<StatTone, string> = {
  default: "bg-muted text-muted-foreground",
  primary: "bg-accent text-primary",
  success: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  danger: "bg-danger-bg text-danger",
};

const VALUE_TONE: Record<StatTone, string> = {
  default: "text-foreground",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  Icon: LucideIcon;
  tone?: StatTone;
  href?: string;
  className?: string;
}

export function StatCard({
  label,
  value,
  helper,
  Icon,
  tone = "default",
  href,
  className,
}: StatCardProps) {
  const inner = (
    <div
      className={cn(
        "group relative flex h-full flex-col justify-between gap-3 rounded-xl border border-border bg-card p-5 transition-all duration-200",
        href &&
          "hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground">
          {label}
        </span>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            ICON_TONE[tone],
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <p
          className={cn(
            "text-2xl font-bold tracking-tight tabular-nums",
            VALUE_TONE[tone],
          )}
        >
          {value}
        </p>
        {helper && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{helper}</p>
            {href && (
              <ArrowUpRight
                className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {inner}
      </Link>
    );
  }

  return inner;
}

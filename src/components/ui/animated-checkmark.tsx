"use client";

import { cn } from "@/lib/utils";

interface AnimatedCheckmarkProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASS = {
  sm: "size-4",
  md: "size-6",
  lg: "size-10",
} as const;

/**
 * SVG checkmark dengan microanimation stroke-dashoffset untuk feedback sukses.
 * Menghormati `prefers-reduced-motion` lewat CSS di `globals.css`.
 */
export function AnimatedCheckmark({
  className,
  size = "sm",
}: AnimatedCheckmarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn(
        "shrink-0 text-success animate-pop-in",
        SIZE_CLASS[size],
        className,
      )}
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2"
        className="animate-check-circle"
      />
      <path
        d="M8 12.5l2.6 2.6L16.5 9.2"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="animate-check-stroke"
      />
    </svg>
  );
}

"use client";

import { useRef } from "react";
import { formatRupiahDigits, parseRupiahInput } from "@/lib/format";
import { cn } from "@/lib/utils";

interface RupiahInputProps {
  id?: string;
  name?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  ariaDescribedBy?: string;
  className?: string;
}

/**
 * Input nominal rupiah dengan awalan "Rp" dan pemisah ribuan titik otomatis (mis. 1.450.000).
 * Menggunakan `inputMode="numeric"` untuk keyboard angka di ponsel tanpa spinner bawaan browser.
 */
export function RupiahInput({
  id,
  name,
  value,
  onChange,
  placeholder = "0",
  required,
  disabled,
  ariaDescribedBy,
  className,
}: RupiahInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const displayValue = formatRupiahDigits(value);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    const selectionStart = e.target.selectionStart ?? raw.length;
    const digitsBeforeCursor = raw
      .slice(0, selectionStart)
      .replace(/\D/g, "").length;

    const parsed = parseRupiahInput(raw);
    onChange(parsed);

    const nextFormatted = formatRupiahDigits(parsed);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el || document.activeElement !== el) return;

      let seenDigits = 0;
      let nextPos = nextFormatted.length;
      for (let i = 0; i < nextFormatted.length; i += 1) {
        if (/\d/.test(nextFormatted[i] ?? "")) {
          seenDigits += 1;
        }
        if (seenDigits >= digitsBeforeCursor) {
          nextPos = digitsBeforeCursor === 0 ? 0 : i + 1;
          break;
        }
      }
      el.setSelectionRange(nextPos, nextPos);
    });
  }

  return (
    <div
      className={cn(
        "flex h-9 items-center overflow-hidden rounded-lg border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20",
        disabled && "bg-muted/50 opacity-70",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex h-full select-none items-center border-r border-border bg-muted/60 px-3 text-xs font-semibold text-muted-foreground"
      >
        Rp
      </span>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-describedby={ariaDescribedBy}
        className="h-full w-full bg-transparent px-3 text-right text-sm font-medium tabular-nums text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
      />
    </div>
  );
}

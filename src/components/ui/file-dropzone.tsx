"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FileDropzoneProps {
  id: string;
  accept: string;
  label: string;
  helperText: string;
  selectedFileName?: string | null;
  disabled?: boolean;
  onFileSelect: (file: File | null) => void;
  className?: string;
}

export function FileDropzone({
  id,
  accept,
  label,
  helperText,
  selectedFileName,
  disabled = false,
  onFileSelect,
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    if (!disabled) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0] ?? null;
    if (file) onFileSelect(file);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    onFileSelect(file);
  }

  function clearFile() {
    if (inputRef.current) inputRef.current.value = "";
    onFileSelect(null);
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "relative flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors",
        isDragging
          ? "border-primary bg-accent/60"
          : "border-input bg-muted/25 hover:border-primary/40 hover:bg-muted/40",
        disabled && "pointer-events-none opacity-60",
        className,
      )}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={handleInputChange}
        className="sr-only"
      />

      {selectedFileName ? (
        <div className="flex w-full max-w-md items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 text-left">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <FileSpreadsheet className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">
                {selectedFileName}
              </p>
              <p className="text-xs text-muted-foreground">File siap diproses</p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            onClick={clearFile}
            aria-label="Hapus file terpilih"
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      ) : (
        <>
          <span className="flex size-10 items-center justify-center rounded-full bg-accent text-primary">
            <Upload className="size-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-0.5">
            <label
              htmlFor={id}
              className="cursor-pointer text-sm font-medium text-foreground hover:text-primary"
            >
              {label}
            </label>
            <p className="text-xs text-muted-foreground">{helperText}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
            className="mt-1 h-8"
          >
            Pilih File
          </Button>
        </>
      )}
    </div>
  );
}

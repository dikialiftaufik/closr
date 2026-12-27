"use client";

import { useEffect, useState } from "react";
import { ExternalLink, FileText, Maximize2, Mic, X } from "lucide-react";

interface ReceiptImageViewerProps {
  src: string;
  alt: string;
  isPdf?: boolean;
  isAudio?: boolean;
  maxHeightClass?: string;
}

export function ReceiptImageViewer({
  src,
  alt,
  isPdf = false,
  isAudio = false,
  maxHeightClass = "max-h-[540px]",
}: ReceiptImageViewerProps) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  if (isAudio) {
    return (
      <div className="w-full space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
          <Mic className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Rekaman Pesan Suara (Voice Note)</span>
        </div>
        <audio controls src={src} className="w-full" aria-label={alt}>
          Browser tidak mendukung pemutar audio.
        </audio>
        <div className="flex justify-end">
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <span>Buka Audio di Tab Baru</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  if (isPdf) {
    return (
      <div className="w-full space-y-2.5">
        <iframe
          src={src}
          title={alt}
          className="h-[460px] w-full rounded-lg border border-border bg-card"
        />
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <FileText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Dokumen PDF
          </span>
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span>Buka PDF di Tab Baru</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="group relative flex w-full flex-col items-center">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="relative max-w-full cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          aria-label={`Perbesar ${alt}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className={`${maxHeightClass} w-auto max-w-full rounded-lg object-contain shadow-xs transition-opacity duration-150 group-hover:opacity-95`}
          />
          <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-md bg-foreground/80 px-2.5 py-1 text-[11px] font-medium text-background shadow-sm backdrop-blur-xs">
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            Perbesar
          </span>
        </button>
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/85 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Tutup tampilan penuh"
            className="fixed top-4 right-4 inline-flex items-center gap-1.5 rounded-lg bg-surface/95 px-3 py-2 text-xs font-medium text-foreground shadow-lg hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Tutup (Esc)</span>
          </button>

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}

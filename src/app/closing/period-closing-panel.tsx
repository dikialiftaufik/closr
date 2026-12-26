"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import { closePeriodAction } from "@/app/actions/m6-actions";
import type { MemberRole } from "@/db/types";
import { formatPeriodMonthLabel } from "@/domain/periods";
import { formatDateTimeId } from "@/lib/format";

interface PeriodClosingPanelProps {
  selectedMonth: string;
  availableMonths: string[];
  periodStatus: "open" | "closed";
  closedAt: string | null;
  closedByName: string | null;
  isReadyToClose: boolean;
  actorRole: MemberRole;
  closedMonthsList: Array<{
    month: string;
    closedAt: string | null;
    closedByName: string | null;
  }>;
}

export function PeriodClosingPanel({
  selectedMonth,
  availableMonths,
  periodStatus,
  closedAt,
  closedByName,
  isReadyToClose,
  actorRole,
  closedMonthsList,
}: PeriodClosingPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const monthLabel = formatPeriodMonthLabel(selectedMonth);
  const isOwner = actorRole === "owner";

  function handleChangeMonth(nextMonth: string) {
    setErrorMsg(null);
    setSuccessMsg(null);
    router.push(`/closing?period=${encodeURIComponent(nextMonth)}`);
  }

  function handleConfirmClose(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await closePeriodAction({
        month: selectedMonth,
        reason: reason.trim() || undefined,
      });

      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal menutup periode.");
        return;
      }

      setDialogOpen(false);
      setReason("");
      setSuccessMsg(
        `Periode ${monthLabel} berhasil ditutup dan dikunci. Data pada periode ini tidak dapat diubah lagi.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="closing-period-select"
              className="block text-xs font-medium text-slate-600"
            >
              Pilih Periode Bulanan
            </label>
            <select
              id="closing-period-select"
              value={selectedMonth}
              onChange={(e) => handleChangeMonth(e.target.value)}
              className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatPeriodMonthLabel(m)} ({m})
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4 sm:pt-5">
            {periodStatus === "closed" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tertutup & Terkunci</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-success">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Terbuka</span>
              </span>
            )}
          </div>
        </div>

        <div>
          {periodStatus === "closed" ? (
            <p className="text-xs text-slate-600">
              Ditutup{" "}
              {closedAt ? `pada ${formatDateTimeId(closedAt)}` : ""}
              {closedByName ? ` oleh ${closedByName}` : ""}.
            </p>
          ) : isOwner ? (
            <button
              type="button"
              disabled={!isReadyToClose || isPending}
              onClick={() => {
                setErrorMsg(null);
                setDialogOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Tutup Periode {monthLabel}</span>
            </button>
          ) : (
            <p className="text-xs text-slate-600">
              Hanya Pemilik Usaha yang dapat menutup periode bulanan.
            </p>
          )}
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-danger"
        >
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-success"
        >
          {successMsg}
        </div>
      )}

      {periodStatus === "closed" ? (
        <div className="flex items-start gap-3 rounded-xl border border-slate-300 bg-slate-100/80 p-5">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-slate-700" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-foreground">
              Periode {monthLabel} sudah ditutup dan terkunci
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Seluruh nota, invoice, anggaran bulanan, dan rekonsiliasi pada periode ini tidak dapat diubah atau ditambahkan lagi.
            </p>
          </div>
        </div>
      ) : (
        <div
          className={`flex items-center justify-between gap-4 rounded-xl border p-5 ${
            isReadyToClose
              ? "border-emerald-200 bg-emerald-50"
              : "border-amber-200 bg-amber-50/70"
          }`}
        >
          <div className="flex items-center gap-3">
            {isReadyToClose ? (
              <CheckCircle2
                className="h-6 w-6 shrink-0 text-success"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="h-6 w-6 shrink-0 text-warning"
                aria-hidden="true"
              />
            )}
            <div>
              <p className="text-sm font-semibold text-foreground">
                {isReadyToClose
                  ? `Semua daftar periksa ${monthLabel} bersih — siap ditutup`
                  : `Masih ada item di ${monthLabel} yang perlu diselesaikan sebelum tutup periode`}
              </p>
              <p className="text-xs text-slate-600">
                {isReadyToClose
                  ? isOwner
                    ? "Klik tombol Tutup Periode di atas untuk mengunci data bulan ini."
                    : "Daftar periksa bersih. Pemilik Usaha kini dapat menutup periode ini."
                  : "Klik tautan pada masing-masing bagian di bawah untuk menyelesaikan masalah."}
              </p>
            </div>
          </div>
        </div>
      )}

      {closedMonthsList.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-surface p-5">
          <h2 className="text-sm font-semibold text-foreground">
            Riwayat Periode Tertutup ({closedMonthsList.length})
          </h2>
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {closedMonthsList.map((item) => (
              <li
                key={item.month}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  {formatPeriodMonthLabel(item.month)} ({item.month})
                </span>
                <span className="text-slate-600">
                  {item.closedAt ? formatDateTimeId(item.closedAt) : "Terkunci"}
                  {item.closedByName ? ` · ${item.closedByName}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-period-dialog-title"
          onClick={() => {
            if (!isPending) setDialogOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3
                id="close-period-dialog-title"
                className="text-base font-semibold text-foreground"
              >
                Konfirmasi Tutup Periode {monthLabel}
              </h3>
              <button
                type="button"
                aria-label="Tutup dialog"
                disabled={isPending}
                onClick={() => setDialogOpen(false)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600">
              Setelah periode ditutup, seluruh nota, invoice, mutasi rekonsiliasi, dan anggaran bulanan pada{" "}
              <strong className="text-foreground">{monthLabel}</strong> akan dikunci dan tidak bisa diubah lagi.
            </p>

            <form onSubmit={handleConfirmClose} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="close-period-reason"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Catatan Penutupan (opsional)
                </label>
                <input
                  id="close-period-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={`Contoh: Tutup buku bulanan ${monthLabel} telah diverifikasi`}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setDialogOpen(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isPending ? "Menutup…" : "Kunci & Tutup Periode"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

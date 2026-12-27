"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { closePeriodAction } from "@/app/actions/m6-actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const monthLabel = formatPeriodMonthLabel(selectedMonth);
  const isOwner = actorRole === "owner";

  function handleChangeMonth(nextMonth: string) {
    setErrorMsg(null);
    router.push(`/closing?period=${encodeURIComponent(nextMonth)}`);
  }

  function handleConfirmClose() {
    setErrorMsg(null);

    startTransition(async () => {
      const res = await closePeriodAction({
        month: selectedMonth,
        reason: reason.trim() || undefined,
      });

      if (!res.ok) {
        const msg = res.error ?? "Gagal menutup periode.";
        setErrorMsg(msg);
        setConfirmOpen(false);
        toast.error(msg);
        return;
      }

      setConfirmOpen(false);
      setReason("");
      toast.success(
        `Periode ${monthLabel} berhasil ditutup dan dikunci. Data pada periode ini tidak dapat diubah lagi.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="py-5">
        <CardContent className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="closing-period-select" className="text-xs">
                Pilih Periode Bulanan
              </Label>
              <select
                id="closing-period-select"
                value={selectedMonth}
                onChange={(e) => handleChangeMonth(e.target.value)}
                className="h-9 min-w-56 rounded-md border border-input bg-card px-3 py-1 text-sm font-medium text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatPeriodMonthLabel(m)} ({m})
                  </option>
                ))}
              </select>
            </div>

            <div className="pb-1">
              {periodStatus === "closed" ? (
                <Badge
                  variant="secondary"
                  className="gap-1.5 border border-border px-3 py-1 text-xs font-semibold"
                >
                  <Lock className="size-3.5" aria-hidden="true" />
                  <span>Tertutup &amp; Terkunci</span>
                </Badge>
              ) : (
                <Badge className="gap-1.5 border border-emerald-200 bg-success-bg px-3 py-1 text-xs font-semibold text-success">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  <span>Terbuka</span>
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {periodStatus === "closed" ? (
              <p className="text-xs text-muted-foreground">
                Ditutup {closedAt ? `pada ${formatDateTimeId(closedAt)}` : ""}
                {closedByName ? ` oleh ${closedByName}` : ""}.
              </p>
            ) : isOwner ? (
              <Button
                type="button"
                variant="destructive"
                disabled={!isReadyToClose || isPending}
                onClick={() => {
                  setErrorMsg(null);
                  setConfirmOpen(true);
                }}
              >
                <Lock className="size-4" aria-hidden="true" />
                <span>Tutup &amp; Kunci Periode</span>
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                Hanya Pemilik Usaha yang dapat menutup periode bulanan.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {errorMsg && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {periodStatus === "closed" ? (
        <Alert className="border-border bg-muted/50">
          <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
          <AlertDescription className="text-foreground">
            <span className="font-semibold">
              Periode {monthLabel} sudah ditutup dan terkunci.
            </span>
            <span className="text-xs text-muted-foreground">
              Seluruh nota, invoice, anggaran bulanan, dan rekonsiliasi pada periode ini tidak dapat diubah atau ditambahkan lagi.
            </span>
          </AlertDescription>
        </Alert>
      ) : (
        <Card
          className={
            isReadyToClose
              ? "border-emerald-200 bg-success-bg/60 py-4"
              : "border-amber-200 bg-warning-bg/50 py-4"
          }
        >
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-start gap-3">
              {isReadyToClose ? (
                <CheckCircle2
                  className="mt-0.5 size-5 shrink-0 text-success"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="mt-0.5 size-5 shrink-0 text-warning"
                  aria-hidden="true"
                />
              )}
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-semibold text-foreground">
                  {isReadyToClose
                    ? `Semua daftar periksa ${monthLabel} sudah bersih dan siap ditutup`
                    : `Masih ada item di ${monthLabel} yang perlu diselesaikan sebelum tutup periode`}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isReadyToClose
                    ? isOwner
                      ? "Tambahkan catatan penutupan jika diperlukan, lalu klik Tutup & Kunci Periode di atas."
                      : "Daftar periksa bersih. Pemilik Usaha kini dapat menutup periode ini."
                    : "Klik tombol tindak lanjut pada bagian yang belum bersih di bawah untuk menyelesaikan masalah."}
                </p>
              </div>
            </div>

            {isReadyToClose && isOwner && (
              <div className="flex flex-col gap-1.5 sm:max-w-md sm:pl-8">
                <Label htmlFor="close-period-reason" className="text-xs">
                  Catatan Penutupan (opsional)
                </Label>
                <Input
                  id="close-period-reason"
                  type="text"
                  value={reason}
                  disabled={isPending}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={`Contoh: Tutup buku bulanan ${monthLabel} telah diverifikasi`}
                  className="bg-card"
                />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {closedMonthsList.length > 0 && (
        <Card className="gap-3 py-5">
          <CardHeader className="pb-0">
            <CardTitle className="text-sm">
              Riwayat Periode Tertutup ({closedMonthsList.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Periode yang sudah dikunci tidak dapat dibuka kembali.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-xs">
              {closedMonthsList.map((item) => (
                <li
                  key={item.month}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Lock
                      className="size-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    {formatPeriodMonthLabel(item.month)} ({item.month})
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {item.closedAt ? formatDateTimeId(item.closedAt) : "Terkunci"}
                    {item.closedByName ? ` · ${item.closedByName}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Tutup & Kunci Periode ${monthLabel}?`}
        description={`Setelah periode ${monthLabel} ditutup, seluruh nota, invoice, mutasi rekonsiliasi, dan anggaran bulanan pada periode ini akan dikunci dan tidak dapat diubah lagi.`}
        confirmLabel="Tutup & Kunci Periode"
        cancelLabel="Batal"
        variant="destructive"
        isPending={isPending}
        onConfirm={handleConfirmClose}
      />
    </div>
  );
}

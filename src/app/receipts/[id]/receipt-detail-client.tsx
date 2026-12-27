"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Loader2,
  Lock,
  OctagonAlert,
  RotateCcw,
  Save,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  decideReceiptAction,
  updateReceiptAction,
} from "@/app/actions/m3-actions";
import { RupiahInput } from "@/components/rupiah-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { MemberRole, ReceiptStatus } from "@/db/types";
import type { HumanDecisionAction } from "@/domain/approval";
import { formatDateId, formatRupiah } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";

interface CostCenterOption {
  id: string;
  code: string;
  name: string;
}

interface ReceiptDetailClientProps {
  receipt: {
    id: string;
    status: ReceiptStatus;
    vendorName: string | null;
    receiptNumber: string | null;
    docDate: string | null;
    costCenterId: string | null;
    category: string | null;
    totalAmount: number | null;
    paymentMethod: "cash" | "transfer" | "card" | "ewallet" | "other" | null;
  };
  costCenters: CostCenterOption[];
  actorRole: MemberRole;
  hasOverBudgetFinding: boolean;
  isPeriodLocked?: boolean;
  lockedPeriodLabel?: string | null;
}

const ACTION_META: Record<
  HumanDecisionAction,
  {
    title: string;
    description: string;
    confirmLabel: string;
    placeholder: string;
    buttonClass: string;
  }
> = {
  approve: {
    title: "Setujui Nota",
    description:
      "Nota yang disetujui akan masuk ke perhitungan anggaran dan laporan keuangan.",
    confirmLabel: "Konfirmasi Setujui",
    placeholder: "Contoh: Harga sesuai kesepakatan lapangan untuk tamu tambahan",
    buttonClass: "bg-success text-white hover:bg-success/90",
  },
  reject: {
    title: "Tolak Nota",
    description:
      "Nota yang ditolak tidak dihapus, melainkan dicatat sebagai Ditolak di jejak audit.",
    confirmLabel: "Konfirmasi Tolak",
    placeholder: "Contoh: Nota ganda dengan pengajuan kemarin",
    buttonClass: "bg-danger text-white hover:bg-danger/90",
  },
  request_revision: {
    title: "Minta Revisi ke Staf",
    description:
      "Alasan ini akan dikirim ke staf lewat chat (jika masih dalam 24 jam) untuk melengkapi bukti.",
    confirmLabel: "Kirim Permintaan Revisi",
    placeholder: "Contoh: Foto bagian bawah nota terpotong, mohon foto ulang",
    buttonClass: "bg-warning text-white hover:bg-warning/90",
  },
  reopen: {
    title: "Buka Ulang Nota",
    description:
      "Nota akan dipindahkan kembali ke Antrean Tinjauan untuk diperiksa ulang.",
    confirmLabel: "Pindahkan ke Antrean",
    placeholder: "Contoh: Perlu pengecekan ulang kategori dan harga satuan",
    buttonClass: "bg-primary text-primary-foreground hover:bg-primary/90",
  },
};

export function ReceiptDetailClient({
  receipt,
  costCenters,
  actorRole,
  hasOverBudgetFinding,
  isPeriodLocked = false,
  lockedPeriodLabel = null,
}: ReceiptDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeAction, setActiveAction] = useState<HumanDecisionAction | null>(
    null,
  );
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [vendorName, setVendorName] = useState(receipt.vendorName ?? "");
  const [receiptNumber, setReceiptNumber] = useState(
    receipt.receiptNumber ?? "",
  );
  const [docDate, setDocDate] = useState(receipt.docDate ?? "");
  const [costCenterId, setCostCenterId] = useState(receipt.costCenterId ?? "");
  const [category, setCategory] = useState(receipt.category ?? "");
  const [totalAmount, setTotalAmount] = useState<number | null>(
    receipt.totalAmount,
  );
  const [paymentMethod, setPaymentMethod] = useState(
    receipt.paymentMethod ?? "",
  );
  const [editReason, setEditReason] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const canEdit =
    !isPeriodLocked &&
    receipt.status !== "approved" &&
    receipt.status !== "rejected";
  const financeBlockedApprove =
    hasOverBudgetFinding && actorRole !== "owner";

  function handleConfirmDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAction) return;
    setDecisionError(null);
    setConflictNotice(null);

    startTransition(async () => {
      const res = await decideReceiptAction({
        receiptId: receipt.id,
        action: activeAction,
        reason: decisionReason,
        expectedStatus: receipt.status,
      });

      if (!res.ok) {
        if (res.code === "CONFLICT") {
          setConflictNotice(
            res.error ??
              "Status nota sudah berubah oleh pengguna lain. Muat ulang untuk memeriksa status terbaru.",
          );
          setActiveAction(null);
          router.refresh();
        } else {
          setDecisionError(res.error ?? "Gagal menyimpan keputusan.");
          toast.error(res.error ?? "Gagal menyimpan keputusan.");
        }
        // Pertahankan isian decisionReason sesuai DESIGN.md §4
        return;
      }

      const actionTitle = ACTION_META[activeAction].title;
      setActiveAction(null);
      setDecisionReason("");
      toast.success(`${actionTitle} berhasil disimpan ke jejak audit.`);
      router.refresh();
    });
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setEditError(null);

    startTransition(async () => {
      const res = await updateReceiptAction({
        receiptId: receipt.id,
        vendorName: vendorName.trim() || null,
        receiptNumber: receiptNumber.trim() || null,
        docDate: docDate.trim() || null,
        costCenterId: costCenterId || null,
        category: category.trim() || null,
        totalAmount,
        paymentMethod:
          (paymentMethod as
            | "cash"
            | "transfer"
            | "card"
            | "ewallet"
            | "other"
            | "") || null,
        reason: editReason,
      });

      if (!res.ok) {
        setEditError(res.error ?? "Gagal menyimpan koreksi nota.");
        toast.error(res.error ?? "Gagal menyimpan koreksi nota.");
        return;
      }

      setIsEditing(false);
      setEditReason("");
      toast.success("Koreksi data tersimpan dan nota sudah diaudit ulang.");
      router.refresh();
    });
  }

  const matchedCostCenter = costCenters.find(
    (c) => c.id === receipt.costCenterId,
  );

  const selectClass =
    "h-9 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20 focus-visible:outline-none";

  return (
    <div className="flex flex-col gap-5">
      {isPeriodLocked && (
        <Alert className="border-border bg-muted/60">
          <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
          <AlertDescription className="text-xs text-muted-foreground">
            Periode <strong>{lockedPeriodLabel ?? "ini"}</strong> sudah ditutup
            dan terkunci. Data maupun status nota tidak dapat diubah lagi.
          </AlertDescription>
        </Alert>
      )}

      {conflictNotice && (
        <Alert className="border-warning/40 bg-warning-bg text-warning">
          <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
          <AlertDescription className="text-warning">
            {conflictNotice}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <CardTitle className="text-base">Data Nota</CardTitle>
          {canEdit && !isEditing && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setEditError(null);
                setIsEditing(true);
              }}
              className="h-8 gap-1.5 text-xs"
            >
              <Edit3 className="size-3.5" aria-hidden="true" />
              <span>Koreksi Data</span>
            </Button>
          )}
        </CardHeader>

        <CardContent>
          {!isEditing ? (
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Vendor</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {receipt.vendorName ?? "Belum terbaca"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Nomor Nota</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {receipt.receiptNumber ?? "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Tanggal Nota</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {receipt.docDate ? formatDateId(receipt.docDate) : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Total Nominal</dt>
                <dd className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                  {receipt.totalAmount !== null
                    ? formatRupiah(receipt.totalAmount)
                    : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Trip / Vila</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {matchedCostCenter
                    ? `${matchedCostCenter.code} · ${matchedCostCenter.name}`
                    : "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Kategori</dt>
                <dd className="mt-0.5 font-medium capitalize text-foreground">
                  {receipt.category ?? "-"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Metode Bayar</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {receipt.paymentMethod
                    ? PAYMENT_METHOD_LABELS[receipt.paymentMethod]
                    : "-"}
                </dd>
              </div>
            </dl>
          ) : (
            <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
              {editError && (
                <Alert
                  variant="destructive"
                  className="border-danger/30 bg-danger-bg text-danger"
                >
                  <AlertDescription className="text-xs text-danger">
                    {editError}
                  </AlertDescription>
                </Alert>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-vendor" className="text-xs">
                    Vendor
                  </Label>
                  <Input
                    id="edit-vendor"
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="Nama toko atau penyedia"
                    className="h-9"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-receipt-number" className="text-xs">
                    Nomor Nota
                  </Label>
                  <Input
                    id="edit-receipt-number"
                    type="text"
                    value={receiptNumber}
                    onChange={(e) => setReceiptNumber(e.target.value)}
                    placeholder="Opsional"
                    className="h-9"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-doc-date" className="text-xs">
                    Tanggal Nota
                  </Label>
                  <Input
                    id="edit-doc-date"
                    type="date"
                    value={docDate}
                    onChange={(e) => setDocDate(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-total-amount" className="text-xs">
                    Total (Rupiah)
                  </Label>
                  <RupiahInput
                    id="edit-total-amount"
                    value={totalAmount}
                    onChange={setTotalAmount}
                    placeholder="Contoh: 1.450.000"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-cost-center" className="text-xs">
                    Trip / Vila
                  </Label>
                  <select
                    id="edit-cost-center"
                    value={costCenterId}
                    onChange={(e) => setCostCenterId(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Belum dipilih</option>
                    {costCenters.map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.code} - {cc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-category" className="text-xs">
                    Kategori
                  </Label>
                  <Input
                    id="edit-category"
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="konsumsi, bbm, tiket, dll"
                    className="h-9"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-payment-method" className="text-xs">
                    Metode Bayar
                  </Label>
                  <select
                    id="edit-payment-method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">Pilih metode pembayaran</option>
                    <option value="cash">Tunai</option>
                    <option value="transfer">Transfer Bank</option>
                    <option value="card">Kartu</option>
                    <option value="ewallet">E-Wallet</option>
                    <option value="other">Lainnya</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edit-reason" className="text-xs">
                  Alasan Koreksi (wajib dicatat di jejak audit)
                </Label>
                <Input
                  id="edit-reason"
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Contoh: Koreksi salah baca angka nol pada total nota"
                  className="h-9"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => {
                    setIsEditing(false);
                    setEditError(null);
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isPending}
                  className="gap-1.5"
                >
                  {isPending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="size-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isPending ? "Menyimpan…" : "Simpan & Audit Ulang"}
                  </span>
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Tombol Aksi Keputusan — menempel di bawah pada ponsel (DESIGN.md §2) */}
      {!isPeriodLocked &&
        (receipt.status === "needs_review" ||
          receipt.status === "auto_recorded" ||
          receipt.status === "failed") && (
          <section
            aria-label="Keputusan nota"
            className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 p-3 shadow-lg backdrop-blur-sm lg:static lg:z-auto lg:rounded-xl lg:border lg:bg-card lg:p-4 lg:shadow-none"
          >
            {receipt.status === "needs_review" ? (
              <div className="mx-auto flex max-w-2xl flex-col gap-2.5 lg:max-w-none">
                {financeBlockedApprove && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-danger">
                    <OctagonAlert
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Nota melebihi anggaran (B-01): hanya Pemilik Usaha yang
                      dapat menyetujui.
                    </span>
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    disabled={financeBlockedApprove || isPending}
                    onClick={() => {
                      setDecisionError(null);
                      setActiveAction("approve");
                    }}
                    className="flex-1 gap-1.5 bg-success text-white hover:bg-success/90 sm:flex-none"
                  >
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    <span>Setujui</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => {
                      setDecisionError(null);
                      setActiveAction("request_revision");
                    }}
                    className="flex-1 gap-1.5 border-warning/40 bg-warning-bg text-warning hover:bg-amber-100 hover:text-warning sm:flex-none"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>Minta Revisi</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => {
                      setDecisionError(null);
                      setActiveAction("reject");
                    }}
                    className="flex-1 gap-1.5 border-danger/30 bg-danger-bg text-danger hover:bg-red-100 hover:text-danger sm:flex-none"
                  >
                    <XCircle className="size-4" aria-hidden="true" />
                    <span>Tolak</span>
                  </Button>
                </div>
              </div>
            ) : receipt.status === "failed" ? (
              <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 lg:max-w-none">
                <p className="text-xs text-muted-foreground">
                  Nota ini gagal diproses. Kamu bisa melengkapi datanya lewat
                  Koreksi Data atau menolaknya agar tercatat di jejak audit.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => {
                    setDecisionError(null);
                    setActiveAction("reject");
                  }}
                  className="gap-1.5 border-danger/30 bg-danger-bg text-danger hover:bg-red-100 hover:text-danger"
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  <span>Tolak</span>
                </Button>
              </div>
            ) : (
              <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 lg:max-w-none">
                <p className="text-xs text-muted-foreground">
                  Nota ini direkap otomatis karena berstatus Aman. Jika perlu
                  diperiksa ulang, pindahkan ke antrean tinjauan.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => {
                    setDecisionError(null);
                    setActiveAction("reopen");
                  }}
                  className="gap-1.5"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Buka Ulang</span>
                </Button>
              </div>
            )}
          </section>
        )}

      {/* Dialog Alasan Keputusan — mobile-first, tidak menutup seluruh layar */}
      <Dialog
        open={activeAction !== null}
        onOpenChange={(open) => {
          if (!open && !isPending) setActiveAction(null);
        }}
      >
        <DialogContent>
          {activeAction && (
            <>
              <DialogHeader>
                <DialogTitle>{ACTION_META[activeAction].title}</DialogTitle>
                <DialogDescription>
                  {ACTION_META[activeAction].description}
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleConfirmDecision}
                className="flex flex-col gap-4"
              >
                {decisionError && (
                  <Alert
                    variant="destructive"
                    className="border-danger/30 bg-danger-bg text-danger"
                  >
                    <AlertDescription className="text-xs text-danger">
                      {decisionError}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="decision-reason-input" className="text-xs">
                    Alasan Keputusan (wajib diisi)
                  </Label>
                  <Textarea
                    id="decision-reason-input"
                    rows={3}
                    required
                    autoFocus
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder={ACTION_META[activeAction].placeholder}
                  />
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => setActiveAction(null)}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={isPending}
                    className={ACTION_META[activeAction].buttonClass}
                  >
                    {isPending && (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                      {isPending
                        ? "Menyimpan…"
                        : ACTION_META[activeAction].confirmLabel}
                    </span>
                  </Button>
                </DialogFooter>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

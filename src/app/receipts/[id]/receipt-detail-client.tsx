"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Lock,
  OctagonAlert,
  RotateCcw,
  Save,
  X,
  XCircle,
} from "lucide-react";
import {
  decideReceiptAction,
  updateReceiptAction,
} from "@/app/actions/m3-actions";
import { RupiahInput } from "@/components/rupiah-input";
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
  { title: string; confirmLabel: string; placeholder: string; tone: string }
> = {
  approve: {
    title: "Setujui Nota",
    confirmLabel: "Konfirmasi Setujui",
    placeholder: "Contoh: Harga sesuai kesepakatan lapangan untuk tamu tambahan",
    tone: "bg-success hover:bg-success/90 text-white",
  },
  reject: {
    title: "Tolak Nota",
    confirmLabel: "Konfirmasi Tolak",
    placeholder: "Contoh: Nota ganda dengan pengajuan kemarin",
    tone: "bg-danger hover:bg-danger/90 text-white",
  },
  request_revision: {
    title: "Minta Revisi ke Staf",
    confirmLabel: "Kirim Permintaan Revisi",
    placeholder: "Contoh: Foto bagian bawah nota terpotong, mohon foto ulang",
    tone: "bg-warning hover:bg-warning/90 text-white",
  },
  reopen: {
    title: "Buka Ulang Nota",
    confirmLabel: "Pindahkan ke Antrean Tinjauan",
    placeholder: "Contoh: Perlu pengecekan ulang kategori dan harga satuan",
    tone: "bg-primary hover:bg-primary/90 text-white",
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

  // State dialog keputusan (alasan dipertahankan jika gagal disimpan sesuai DESIGN.md)
  const [activeAction, setActiveAction] = useState<HumanDecisionAction | null>(
    null,
  );
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // State form koreksi data nota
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

  useEffect(() => {
    if (!activeAction) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !isPending) {
        setActiveAction(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeAction, isPending]);

  function handleConfirmDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAction) return;
    setDecisionError(null);
    setConflictNotice(null);
    setSuccessNotice(null);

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
          router.refresh();
        } else {
          setDecisionError(res.error ?? "Gagal menyimpan keputusan.");
        }
        // Pertahankan isian decisionReason sesuai DESIGN.md §4
        return;
      }

      const actionTitle = ACTION_META[activeAction].title;
      setActiveAction(null);
      setDecisionReason("");
      setSuccessNotice(`${actionTitle} berhasil disimpan ke jejak audit.`);
      router.refresh();
    });
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setEditError(null);
    setSuccessNotice(null);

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
        return;
      }

      setIsEditing(false);
      setEditReason("");
      setSuccessNotice("Koreksi data tersimpan dan nota sudah diaudit ulang.");
      router.refresh();
    });
  }

  const matchedCostCenter = costCenters.find(
    (c) => c.id === receipt.costCenterId,
  );

  return (
    <div className="space-y-5">
      {isPeriodLocked && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
          <p>
            Periode <strong>{lockedPeriodLabel ?? "ini"}</strong> sudah ditutup dan terkunci. Data maupun status nota tidak dapat diubah lagi.
          </p>
        </div>
      )}

      {successNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2.5 rounded-lg border border-success/30 bg-green-50 px-3.5 py-2.5 text-sm text-success"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            aria-label="Tutup notifikasi"
            className="rounded p-0.5 text-success/80 hover:bg-green-100 hover:text-success"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {conflictNotice && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning-bg p-3.5 text-sm text-warning"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <p>{conflictNotice}</p>
        </div>
      )}

      {/* Bagian Data Nota + Mode Koreksi */}
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">Data Nota</h2>
          {canEdit && !isEditing && (
            <button
              type="button"
              onClick={() => {
                setEditError(null);
                setSuccessNotice(null);
                setIsEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Koreksi Data</span>
            </button>
          )}
        </div>

        {!isEditing ? (
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3.5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Vendor</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {receipt.vendorName ?? "Belum terbaca"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Nomor Nota</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {receipt.receiptNumber ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Tanggal Nota</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {receipt.docDate ? formatDateId(receipt.docDate) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Total Nominal</dt>
              <dd className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                {receipt.totalAmount !== null
                  ? formatRupiah(receipt.totalAmount)
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Trip / Vila</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {matchedCostCenter
                  ? `${matchedCostCenter.code} · ${matchedCostCenter.name}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Kategori</dt>
              <dd className="mt-0.5 font-medium capitalize text-foreground">
                {receipt.category ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Metode Bayar</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {receipt.paymentMethod
                  ? PAYMENT_METHOD_LABELS[receipt.paymentMethod]
                  : "—"}
              </dd>
            </div>
          </dl>
        ) : (
          <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
            {editError && (
              <p
                role="alert"
                className="rounded-lg border border-danger/30 bg-red-50 px-3 py-2 text-xs text-danger"
              >
                {editError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="edit-vendor"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Vendor
                </label>
                <input
                  id="edit-vendor"
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="Nama toko atau penyedia"
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-receipt-number"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Nomor Nota
                </label>
                <input
                  id="edit-receipt-number"
                  type="text"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                  placeholder="Opsional"
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-doc-date"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Tanggal Nota
                </label>
                <input
                  id="edit-doc-date"
                  type="date"
                  value={docDate}
                  onChange={(e) => setDocDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-total-amount"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Total (Rupiah)
                </label>
                <RupiahInput
                  id="edit-total-amount"
                  value={totalAmount}
                  onChange={setTotalAmount}
                  placeholder="Contoh: 1.450.000"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-cost-center"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Trip / Vila
                </label>
                <select
                  id="edit-cost-center"
                  value={costCenterId}
                  onChange={(e) => setCostCenterId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                >
                  <option value="">— Belum dipilih —</option>
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.code} — {cc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-category"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Kategori
                </label>
                <input
                  id="edit-category"
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="konsumsi, bbm, tiket, dll"
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-payment-method"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Metode Bayar
                </label>
                <select
                  id="edit-payment-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                >
                  <option value="">— Pilih metode —</option>
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer Bank</option>
                  <option value="card">Kartu</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="other">Lainnya</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-reason"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Alasan Koreksi (wajib dicatat di jejak audit)
              </label>
              <input
                id="edit-reason"
                type="text"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Contoh: Koreksi salah baca angka nol pada total nota"
                className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setIsEditing(false);
                  setEditError(null);
                }}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isPending ? "Menyimpan…" : "Simpan & Audit Ulang"}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Tombol Aksi Keputusan (menempel di bawah pada layar ponsel sesuai DESIGN.md) */}
      {!isPeriodLocked &&
        (receipt.status === "needs_review" ||
          receipt.status === "auto_recorded") && (
        <section
          aria-label="Keputusan nota"
          className="sticky bottom-0 z-10 rounded-xl border border-slate-200 bg-surface/95 p-4 shadow-sm backdrop-blur sm:static sm:shadow-none"
        >
          {receipt.status === "needs_review" ? (
            <div className="space-y-2.5">
              {financeBlockedApprove && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-danger">
                  <OctagonAlert
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Nota melebihi anggaran (B-01): hanya Pemilik Usaha yang
                    dapat menyetujui.
                  </span>
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={financeBlockedApprove || isPending}
                  onClick={() => {
                    setDecisionError(null);
                    setActiveAction("approve");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-success px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-success/90 disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Setujui</span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setDecisionError(null);
                    setActiveAction("request_revision");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-warning/40 bg-warning-bg px-4 py-2.5 text-sm font-medium text-warning transition-colors hover:bg-amber-100 sm:flex-none"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Minta Revisi</span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setDecisionError(null);
                    setActiveAction("reject");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-red-50 px-4 py-2.5 text-sm font-medium text-danger transition-colors hover:bg-red-100 sm:flex-none"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Tolak</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Nota ini direkap otomatis karena berstatus Aman. Jika perlu
                diperiksa ulang, pindahkan ke antrean tinjauan.
              </p>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setDecisionError(null);
                  setActiveAction("reopen");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3.5 py-2 text-xs font-medium text-foreground hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buka Ulang</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Dialog Alasan Keputusan */}
      {activeAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="decision-dialog-title"
          onClick={() => {
            if (!isPending) setActiveAction(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3
                id="decision-dialog-title"
                className="text-base font-semibold text-foreground"
              >
                {ACTION_META[activeAction].title}
              </h3>
              <button
                type="button"
                aria-label="Tutup dialog"
                disabled={isPending}
                onClick={() => setActiveAction(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmDecision} className="mt-4 space-y-4">
              {decisionError && (
                <p
                  role="alert"
                  className="rounded-lg border border-danger/30 bg-red-50 px-3 py-2 text-xs text-danger"
                >
                  {decisionError}
                </p>
              )}

              <div>
                <label
                  htmlFor="decision-reason-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Alasan Keputusan (wajib diisi)
                </label>
                <textarea
                  id="decision-reason-input"
                  rows={3}
                  required
                  autoFocus
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  placeholder={ACTION_META[activeAction].placeholder}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-foreground transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setActiveAction(null)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60 ${ACTION_META[activeAction].tone}`}
                >
                  {isPending
                    ? "Menyimpan…"
                    : ACTION_META[activeAction].confirmLabel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Edit3, Lock, Plus, Save, Wallet, X } from "lucide-react";
import { upsertBudgetAction } from "@/app/actions/m3-actions";
import { RupiahInput } from "@/components/rupiah-input";
import type { CostCenterType, MemberRole } from "@/db/types";
import type { BudgetRowSummary } from "@/domain/budget";
import { formatRupiah } from "@/lib/format";

export interface BudgetCostCenterOption {
  id: string;
  code: string;
  name: string;
  type: CostCenterType;
  is_active: boolean;
}

interface BudgetManagerProps {
  role: MemberRole;
  summaries: BudgetRowSummary[];
  costCenters: BudgetCostCenterOption[];
  categorySuggestions: string[];
}

const PROGRESS_BAR_CLASS: Record<BudgetRowSummary["statusLevel"], string> = {
  ok: "bg-primary",
  info: "bg-amber-500",
  warning: "bg-warning",
  over: "bg-danger",
};

const PCT_TEXT_CLASS: Record<BudgetRowSummary["statusLevel"], string> = {
  ok: "text-primary",
  info: "text-amber-700",
  warning: "text-warning",
  over: "text-danger",
};

const STATUS_LABEL: Record<BudgetRowSummary["statusLevel"], string> = {
  ok: "Dalam batas",
  info: "Perhatian",
  warning: "Hampir habis",
  over: "Melebihi plafon",
};

function getCurrentMonthJakarta(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Asia/Jakarta",
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export function BudgetManager({
  role,
  summaries,
  costCenters,
  categorySuggestions,
}: BudgetManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isOwner = role === "owner";

  // State form tambah anggaran baru
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCostCenterId, setNewCostCenterId] = useState(
    costCenters[0]?.id ?? "",
  );
  const [newCategory, setNewCategory] = useState("");
  const [newMonth, setNewMonth] = useState(getCurrentMonthJakarta);
  const [newAmount, setNewAmount] = useState<number | null>(null);
  const [newReason, setNewReason] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // State form ubah nominal pos anggaran
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState<number | null>(null);
  const [editReason, setEditReason] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const selectedCostCenter = costCenters.find(
    (cc) => cc.id === newCostCenterId,
  );
  const isVillaSelected = selectedCostCenter?.type === "villa";

  function openAddForm() {
    setAddError(null);
    setEditingBudgetId(null);
    if (!newCostCenterId && costCenters[0]) {
      setNewCostCenterId(costCenters[0].id);
    }
    setShowAddForm(true);
  }

  function startEdit(summary: BudgetRowSummary) {
    setShowAddForm(false);
    setEditError(null);
    setSuccessNotice(null);
    setEditingBudgetId(summary.budgetId);
    setEditAmount(summary.budgetAmount);
    setEditReason("");
  }

  function handleCreateBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setAddError(null);
    setSuccessNotice(null);

    if (!newCostCenterId) {
      setAddError("Pilih trip atau vila terlebih dahulu.");
      return;
    }

    if (newAmount === null || newAmount < 0) {
      setAddError("Nominal anggaran harus berupa bilangan bulat rupiah (>= 0).");
      return;
    }

    if (isVillaSelected && !/^\d{4}-(0[1-9]|1[0-2])$/.test(newMonth)) {
      setAddError("Untuk anggaran vila, pilih bulan dengan format YYYY-MM.");
      return;
    }

    if (!newReason.trim()) {
      setAddError("Alasan penetapan anggaran wajib diisi.");
      return;
    }

    const amountToSave = newAmount;
    startTransition(async () => {
      const res = await upsertBudgetAction({
        costCenterId: newCostCenterId,
        category: newCategory.trim(),
        month: isVillaSelected ? newMonth : null,
        amount: amountToSave,
        reason: newReason.trim(),
      });

      if (!res.ok) {
        setAddError(res.error ?? "Gagal menambah pos anggaran.");
        return;
      }

      setShowAddForm(false);
      setNewCategory("");
      setNewAmount(null);
      setNewReason("");
      setSuccessNotice("Pos anggaran baru berhasil ditambahkan.");
      router.refresh();
    });
  }

  function handleUpdateBudget(e: React.FormEvent, summary: BudgetRowSummary) {
    e.preventDefault();
    if (!isOwner) return;
    setEditError(null);
    setSuccessNotice(null);

    if (editAmount === null || editAmount < 0) {
      setEditError("Nominal anggaran harus berupa bilangan bulat rupiah (>= 0).");
      return;
    }

    if (!editReason.trim()) {
      setEditError("Alasan perubahan anggaran wajib diisi.");
      return;
    }

    const amountToSave = editAmount;
    startTransition(async () => {
      const res = await upsertBudgetAction({
        budgetId: summary.budgetId,
        costCenterId: summary.costCenterId,
        category: summary.category,
        month: summary.month,
        amount: amountToSave,
        reason: editReason.trim(),
      });

      if (!res.ok) {
        setEditError(res.error ?? "Gagal memperbarui nominal anggaran.");
        return;
      }

      setEditingBudgetId(null);
      setEditReason("");
      setSuccessNotice("Nominal anggaran berhasil diperbarui.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {successNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2.5 rounded-lg border border-success/30 bg-green-50 px-4 py-2.5 text-sm text-success"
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
      {isOwner ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Setiap penambahan atau perubahan nominal anggaran tercatat di Jejak
            Audit beserta alasannya.
          </p>
          {!showAddForm && costCenters.length > 0 && (
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Anggaran</span>
            </button>
          )}
        </div>
      ) : (
        <div
          role="note"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700"
        >
          <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span>
            Mode baca saja: hanya Pemilik Usaha yang dapat menambah atau
            mengubah pos anggaran.
          </span>
        </div>
      )}

      {isOwner && showAddForm && (
        <section
          aria-label="Form tambah pos anggaran"
          className="rounded-xl border border-primary/30 bg-surface p-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <h2 className="text-base font-semibold text-foreground">
              Tambah Pos Anggaran
            </h2>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              aria-label="Tutup form tambah anggaran"
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleCreateBudget} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="add-cost-center"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Trip / Vila
                </label>
                <select
                  id="add-cost-center"
                  value={newCostCenterId}
                  onChange={(e) => setNewCostCenterId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                >
                  {costCenters.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.code} · {cc.name} (
                      {cc.type === "villa" ? "Vila" : "Trip"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="add-category"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Kategori
                </label>
                <input
                  id="add-category"
                  type="text"
                  list="budget-category-suggestions"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Contoh: konsumsi, transport"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                />
                <datalist id="budget-category-suggestions">
                  {categorySuggestions.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="add-month"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Bulan {isVillaSelected ? "(Wajib untuk vila)" : "(Trip per periode)"}
                </label>
                {isVillaSelected ? (
                  <input
                    id="add-month"
                    type="month"
                    value={newMonth}
                    onChange={(e) => setNewMonth(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                  />
                ) : (
                  <input
                    id="add-month"
                    type="text"
                    value="Berlaku sepanjang trip"
                    disabled
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="add-amount"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Nominal Anggaran (Rupiah)
                </label>
                <RupiahInput
                  id="add-amount"
                  value={newAmount}
                  onChange={setNewAmount}
                  placeholder="Contoh: 2.500.000"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="add-reason"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Alasan Penetapan Anggaran (Wajib)
              </label>
              <input
                id="add-reason"
                type="text"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                placeholder="Contoh: Plafon operasional trip Bali grup 12 orang"
                required
                className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
            </div>

            {addError && (
              <p
                role="alert"
                className="rounded-lg border border-danger/30 bg-red-50 px-3 py-2 text-xs text-danger"
              >
                {addError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                disabled={isPending}
                className="rounded-lg border border-slate-300 bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isPending ? "Menyimpan…" : "Simpan Anggaran"}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {summaries.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-surface px-6 py-14 text-center">
          <Wallet
            className="mx-auto h-9 w-9 text-slate-400"
            aria-hidden="true"
          />
          <p className="mt-3 text-base font-medium text-foreground">
            Belum ada anggaran.
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {isOwner
              ? "Tambahkan plafon per trip atau per vila agar pengawasan pemakaian berjalan otomatis."
              : "Pemilik Usaha belum menetapkan pos anggaran untuk perusahaan ini."}
          </p>
          {isOwner && !showAddForm && costCenters.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={openAddForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {summaries.map((item) => {
            const isEditingThis = editingBudgetId === item.budgetId;
            const progressWidth = Math.min(Math.max(item.usedPct, 0), 100);

            return (
              <article
                key={item.budgetId}
                className="rounded-xl border border-slate-200 bg-surface p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                        {item.costCenterCode}
                      </span>
                      <h2 className="text-base font-semibold text-foreground">
                        {item.costCenterName}
                      </h2>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {item.costCenterType === "villa" ? "Vila" : "Trip"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Kategori:{" "}
                      <span className="font-medium capitalize text-foreground">
                        {item.category}
                      </span>
                      {item.month ? (
                        <>
                          {" · "}
                          Bulan:{" "}
                          <span className="font-medium tabular-nums text-foreground">
                            {item.month}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right">
                      <p className="text-xs text-slate-500">Plafon Anggaran</p>
                      <p className="text-base font-semibold tabular-nums text-foreground">
                        {formatRupiah(item.budgetAmount)}
                      </p>
                    </div>
                    {isOwner && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ubah Nominal</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      Pemakaian terpakai terhadap anggaran (
                      {STATUS_LABEL[item.statusLevel]})
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${PCT_TEXT_CLASS[item.statusLevel]}`}
                    >
                      {item.usedPct}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Pemakaian anggaran ${item.costCenterCode} kategori ${item.category}`}
                    aria-valuenow={Math.round(item.usedPct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={`h-full rounded-full transition-all ${PROGRESS_BAR_CLASS[item.statusLevel]}`}
                      style={{ width: `${progressWidth}%` }}
                    />
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-slate-500">Terpakai</dt>
                    <dd className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                      {formatRupiah(item.spentAmount)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Tertahan (Menunggu Cek)</dt>
                    <dd className="mt-0.5 text-sm font-semibold tabular-nums text-warning">
                      {formatRupiah(item.pendingAmount)}
                    </dd>
                  </div>
                  <div className="sm:text-right">
                    <dt className="text-slate-500">Sisa Anggaran</dt>
                    <dd
                      className={`mt-0.5 text-sm font-semibold tabular-nums ${
                        item.remainingAmount < 0
                          ? "text-danger"
                          : "text-success"
                      }`}
                    >
                      {formatRupiah(item.remainingAmount)}
                    </dd>
                  </div>
                </dl>

                {isOwner && isEditingThis && (
                  <form
                    onSubmit={(e) => handleUpdateBudget(e, item)}
                    className="mt-4 space-y-3 rounded-lg border border-primary/30 bg-slate-50 p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`edit-amount-${item.budgetId}`}
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Nominal Anggaran Baru (Rupiah)
                        </label>
                        <RupiahInput
                          id={`edit-amount-${item.budgetId}`}
                          value={editAmount}
                          onChange={setEditAmount}
                          required
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-reason-${item.budgetId}`}
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Alasan Perubahan (Wajib)
                        </label>
                        <input
                          id={`edit-reason-${item.budgetId}`}
                          type="text"
                          value={editReason}
                          onChange={(e) => setEditReason(e.target.value)}
                          placeholder="Contoh: Penambahan peserta trip 4 orang"
                          required
                          className="w-full rounded-lg border border-slate-300 bg-surface px-3 py-2 text-sm text-foreground placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                        />
                      </div>
                    </div>

                    {editError && (
                      <p
                        role="alert"
                        className="rounded-lg border border-danger/30 bg-red-50 px-3 py-2 text-xs text-danger"
                      >
                        {editError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingBudgetId(null)}
                        disabled={isPending}
                        className="rounded-lg border border-slate-300 bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isPending}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isPending ? "Menyimpan…" : "Simpan"}</span>
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

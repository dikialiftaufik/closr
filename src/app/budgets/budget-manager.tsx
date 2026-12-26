"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Save,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { upsertBudgetAction } from "@/app/actions/m3-actions";
import { PageHeader } from "@/components/layout/page-header";
import { RupiahInput } from "@/components/rupiah-input";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { CostCenterType, MemberRole } from "@/db/types";
import type { BudgetRowSummary } from "@/domain/budget";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  children?: React.ReactNode;
}

const PROGRESS_INDICATOR_CLASS: Record<BudgetRowSummary["statusLevel"], string> =
  {
    ok: "[&>[data-slot=progress-indicator]]:bg-primary",
    info: "[&>[data-slot=progress-indicator]]:bg-amber-500",
    warning: "[&>[data-slot=progress-indicator]]:bg-warning",
    over: "[&>[data-slot=progress-indicator]]:bg-danger",
  };

const PCT_TEXT_CLASS: Record<BudgetRowSummary["statusLevel"], string> = {
  ok: "text-primary",
  info: "text-amber-700",
  warning: "text-warning",
  over: "text-danger",
};

const STATUS_BADGE_CLASS: Record<BudgetRowSummary["statusLevel"], string> = {
  ok: "border-primary/20 bg-accent text-primary",
  info: "border-amber-200 bg-amber-50 text-amber-700",
  warning: "border-amber-200 bg-warning-bg text-warning",
  over: "border-red-200 bg-danger-bg text-danger",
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
  children,
}: BudgetManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isOwner = role === "owner";

  // Dialog tambah pos anggaran baru
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newCostCenterId, setNewCostCenterId] = useState(
    costCenters[0]?.id ?? "",
  );
  const [newCategory, setNewCategory] = useState("");
  const [newMonth, setNewMonth] = useState(getCurrentMonthJakarta);
  const [newAmount, setNewAmount] = useState<number | null>(null);
  const [newReason, setNewReason] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  // Dialog ubah nominal pos anggaran
  const [editingBudget, setEditingBudget] = useState<BudgetRowSummary | null>(
    null,
  );
  const [editAmount, setEditAmount] = useState<number | null>(null);
  const [editReason, setEditReason] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const selectedCostCenter = costCenters.find(
    (cc) => cc.id === newCostCenterId,
  );
  const isVillaSelected = selectedCostCenter?.type === "villa";

  function openAddDialog() {
    setAddError(null);
    if (!newCostCenterId && costCenters[0]) {
      setNewCostCenterId(costCenters[0].id);
    }
    setAddDialogOpen(true);
  }

  function openEditDialog(summary: BudgetRowSummary) {
    setEditError(null);
    setEditingBudget(summary);
    setEditAmount(summary.budgetAmount);
    setEditReason("");
  }

  function handleCreateBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner) return;
    setAddError(null);

    if (!newCostCenterId) {
      setAddError("Pilih trip atau vila terlebih dahulu.");
      return;
    }

    if (newAmount === null || newAmount < 0) {
      setAddError(
        "Nominal anggaran harus berupa bilangan bulat rupiah (>= 0).",
      );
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
        const msg = res.error ?? "Gagal menambah pos anggaran.";
        setAddError(msg);
        toast.error(msg);
        return;
      }

      setAddDialogOpen(false);
      setNewCategory("");
      setNewAmount(null);
      setNewReason("");
      toast.success("Pos anggaran baru berhasil ditambahkan.");
      router.refresh();
    });
  }

  function handleUpdateBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || !editingBudget) return;
    setEditError(null);

    if (editAmount === null || editAmount < 0) {
      setEditError(
        "Nominal anggaran harus berupa bilangan bulat rupiah (>= 0).",
      );
      return;
    }

    if (!editReason.trim()) {
      setEditError("Alasan perubahan anggaran wajib diisi.");
      return;
    }

    const target = editingBudget;
    const amountToSave = editAmount;
    startTransition(async () => {
      const res = await upsertBudgetAction({
        budgetId: target.budgetId,
        costCenterId: target.costCenterId,
        category: target.category,
        month: target.month,
        amount: amountToSave,
        reason: editReason.trim(),
      });

      if (!res.ok) {
        const msg = res.error ?? "Gagal memperbarui nominal anggaran.";
        setEditError(msg);
        toast.error(msg);
        return;
      }

      setEditingBudget(null);
      setEditReason("");
      toast.success("Nominal anggaran berhasil diperbarui.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Anggaran"
        description="Pantau pemakaian anggaran per trip dan per vila. Nota yang masih menunggu tinjauan atau klarifikasi dihitung terpisah pada kolom Tertahan."
        actions={
          isOwner && costCenters.length > 0 ? (
            <Button type="button" onClick={openAddDialog}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Tambah Pos Anggaran</span>
            </Button>
          ) : null
        }
      />

      {children}

      {isOwner ? (
        <p className="text-xs text-muted-foreground">
          Setiap penambahan atau perubahan nominal anggaran tercatat otomatis di
          Jejak Audit beserta alasannya.
        </p>
      ) : (
        <Alert className="bg-muted/40">
          <Lock className="size-4 text-muted-foreground" aria-hidden="true" />
          <AlertDescription className="text-xs">
            Mode baca saja: hanya Pemilik Usaha yang dapat menambah atau
            mengubah pos anggaran.
          </AlertDescription>
        </Alert>
      )}

      {summaries.length === 0 ? (
        <EmptyState
          Icon={Wallet}
          title="Belum ada anggaran."
          description={
            isOwner
              ? "Tambahkan plafon per trip atau per vila agar pengawasan pemakaian berjalan otomatis."
              : "Pemilik Usaha belum menetapkan pos anggaran untuk perusahaan ini."
          }
          action={
            isOwner && costCenters.length > 0 ? (
              <Button type="button" onClick={openAddDialog}>
                <Plus className="size-4" aria-hidden="true" />
                <span>Tambah Pos Anggaran</span>
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {summaries.map((item) => {
            const progressValue = Math.min(Math.max(item.usedPct, 0), 100);

            return (
              <Card key={item.budgetId} className="gap-4 py-5">
                <CardHeader className="gap-3 pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="rounded-md font-mono font-semibold"
                        >
                          {item.costCenterCode}
                        </Badge>
                        <CardTitle className="text-base">
                          {item.costCenterName}
                        </CardTitle>
                        <Badge variant="outline" className="text-[11px]">
                          {item.costCenterType === "villa" ? "Vila" : "Trip"}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[11px]",
                            STATUS_BADGE_CLASS[item.statusLevel],
                          )}
                        >
                          {STATUS_LABEL[item.statusLevel]}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        Kategori:{" "}
                        <span className="font-medium capitalize text-foreground">
                          {item.category}
                        </span>
                        {item.month ? (
                          <>
                            {" · "}Bulan:{" "}
                            <span className="font-medium tabular-nums text-foreground">
                              {item.month}
                            </span>
                          </>
                        ) : null}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="text-right">
                        <p className="text-xs text-muted-foreground">Plafon</p>
                        <p className="text-right text-base font-semibold tabular-nums text-foreground">
                          {formatRupiah(item.budgetAmount)}
                        </p>
                      </div>
                      {isOwner && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditDialog(item)}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>Ubah</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        Pemakaian terpakai terhadap plafon
                      </span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          PCT_TEXT_CLASS[item.statusLevel],
                        )}
                      >
                        {item.usedPct}%
                      </span>
                    </div>
                    <Progress
                      value={progressValue}
                      aria-label={`Pemakaian anggaran ${item.costCenterCode} kategori ${item.category}`}
                      className={cn(
                        "h-2.5 bg-muted",
                        PROGRESS_INDICATOR_CLASS[item.statusLevel],
                      )}
                    />
                  </div>

                  <dl className="grid grid-cols-1 gap-3 border-t border-border pt-3 text-xs sm:grid-cols-3">
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">Terpakai</dt>
                      <dd className="text-sm font-semibold tabular-nums text-foreground">
                        {formatRupiah(item.spentAmount)}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">
                        Tertahan (Menunggu Cek)
                      </dt>
                      <dd className="text-sm font-semibold tabular-nums text-warning">
                        {formatRupiah(item.pendingAmount)}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5 sm:text-right">
                      <dt className="text-muted-foreground">Sisa</dt>
                      <dd
                        className={cn(
                          "text-sm font-semibold tabular-nums sm:text-right",
                          item.remainingAmount < 0
                            ? "text-danger"
                            : "text-success",
                        )}
                      >
                        {formatRupiah(item.remainingAmount)}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Dialog Tambah Pos Anggaran */}
      <Dialog
        open={addDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) setAddDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Pos Anggaran</DialogTitle>
            <DialogDescription>
              Tetapkan plafon anggaran baru per trip atau per vila. Perubahan
              dicatat di Jejak Audit.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateBudget} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-cost-center">Trip / Vila</Label>
              <Select
                value={newCostCenterId}
                onValueChange={setNewCostCenterId}
                disabled={isPending}
              >
                <SelectTrigger id="add-cost-center" className="w-full">
                  <SelectValue placeholder="Pilih trip atau vila" />
                </SelectTrigger>
                <SelectContent>
                  {costCenters.map((cc) => (
                    <SelectItem key={cc.id} value={cc.id}>
                      {cc.code} · {cc.name} (
                      {cc.type === "villa" ? "Vila" : "Trip"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="add-category">Kategori</Label>
                <Input
                  id="add-category"
                  type="text"
                  list="budget-category-suggestions"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Contoh: konsumsi, transport"
                  disabled={isPending}
                  required
                />
                <datalist id="budget-category-suggestions">
                  {categorySuggestions.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="add-month">
                  {isVillaSelected ? "Bulan (Wajib untuk vila)" : "Periode"}
                </Label>
                {isVillaSelected ? (
                  <Input
                    id="add-month"
                    type="month"
                    value={newMonth}
                    onChange={(e) => setNewMonth(e.target.value)}
                    disabled={isPending}
                    required
                  />
                ) : (
                  <Input
                    id="add-month"
                    type="text"
                    value="Berlaku sepanjang trip"
                    disabled
                  />
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-amount">Nominal Anggaran (Rupiah)</Label>
              <RupiahInput
                id="add-amount"
                value={newAmount}
                onChange={setNewAmount}
                placeholder="Contoh: 2.500.000"
                disabled={isPending}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-reason">
                Alasan Penetapan Anggaran (Wajib)
              </Label>
              <Textarea
                id="add-reason"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                placeholder="Contoh: Plafon operasional trip Bali grup 12 orang"
                rows={2}
                disabled={isPending}
                required
              />
            </div>

            {addError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{addError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddDialogOpen(false)}
                disabled={isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-4" aria-hidden="true" />
                )}
                <span>{isPending ? "Menyimpan…" : "Simpan Anggaran"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Ubah Nominal Anggaran */}
      <Dialog
        open={editingBudget !== null}
        onOpenChange={(open) => {
          if (!isPending && !open) setEditingBudget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ubah Nominal Anggaran</DialogTitle>
            {editingBudget && (
              <DialogDescription>
                {editingBudget.costCenterCode} · {editingBudget.costCenterName}{" "}
                — Kategori{" "}
                <span className="capitalize">{editingBudget.category}</span>
                {editingBudget.month ? ` (${editingBudget.month})` : ""}
              </DialogDescription>
            )}
          </DialogHeader>

          <form onSubmit={handleUpdateBudget} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-budget-amount">
                Nominal Anggaran Baru (Rupiah)
              </Label>
              <RupiahInput
                id="edit-budget-amount"
                value={editAmount}
                onChange={setEditAmount}
                disabled={isPending}
                required
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-budget-reason">
                Alasan Perubahan (Wajib)
              </Label>
              <Textarea
                id="edit-budget-reason"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Contoh: Penambahan peserta trip 4 orang"
                rows={2}
                disabled={isPending}
                required
              />
            </div>

            {editError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{editError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingBudget(null)}
                disabled={isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-4" aria-hidden="true" />
                )}
                <span>{isPending ? "Menyimpan…" : "Simpan Perubahan"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

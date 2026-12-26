"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Lock,
  Plus,
  Receipt,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  createInvoiceAction,
  transitionInvoiceStatusAction,
} from "@/app/actions/m4-actions";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatCard } from "@/components/ui/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { CostCenterRow, InvoiceRow, InvoiceType } from "@/db/types";
import { formatDateId, formatRupiah } from "@/lib/format";
import { INVOICE_STATUS_LABELS, INVOICE_TYPE_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

interface InvoiceManagerProps {
  costCenters: Pick<CostCenterRow, "id" | "code" | "name" | "type">[];
  invoices: InvoiceRow[];
}

const STATUS_BADGE_STYLES = {
  draft: "border-border bg-secondary text-secondary-foreground",
  approved: "border-emerald-200 bg-success-bg text-success",
  sent: "border-blue-200 bg-accent text-primary",
} as const;

export function InvoiceManager({ costCenters, invoices }: InvoiceManagerProps) {
  const router = useRouter();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [costCenterId, setCostCenterId] = useState(costCenters[0]?.id ?? "");
  const [type, setType] = useState<InvoiceType>("dp");
  const [clientName, setClientName] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [issuedDate, setIssuedDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingTransition, setPendingTransition] = useState<{
    invoice: InvoiceRow;
    nextStatus: "approved" | "sent";
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function openCreateDialog() {
    setFormError(null);
    if (!costCenterId && costCenters[0]) {
      setCostCenterId(costCenters[0].id);
    }
    setCreateDialogOpen(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    if (!costCenterId) {
      setFormError("Pilih trip atau vila terlebih dahulu.");
      return;
    }
    if (!amount || amount <= 0) {
      setFormError("Masukkan nominal invoice lebih dari Rp0.");
      return;
    }

    const amountValue = amount;
    startTransition(async () => {
      const res = await createInvoiceAction({
        costCenterId,
        type,
        clientName,
        amount: amountValue,
        issuedDate,
        notes: notes.trim() || null,
      });

      if (!res.ok) {
        const msg = res.error ?? "Gagal mencatat invoice.";
        setFormError(msg);
        toast.error(msg);
        return;
      }

      setCreateDialogOpen(false);
      setClientName("");
      setAmount(null);
      setNotes("");
      toast.success("Invoice berhasil dicatat sebagai draf.");
      router.refresh();
    });
  }

  function confirmTransition() {
    if (!pendingTransition) return;
    const { invoice, nextStatus } = pendingTransition;

    startTransition(async () => {
      const res = await transitionInvoiceStatusAction({
        invoiceId: invoice.id,
        nextStatus,
      });

      if (!res.ok) {
        toast.error(res.error ?? "Gagal memperbarui status invoice.");
        setPendingTransition(null);
        return;
      }

      setPendingTransition(null);
      toast.success(
        nextStatus === "approved"
          ? "Invoice disetujui dan masuk perhitungan pendapatan."
          : "Invoice ditandai sudah terkirim ke klien.",
      );
      router.refresh();
    });
  }

  const totalApprovedRevenue = invoices
    .filter((i) => i.status === "approved" || i.status === "sent")
    .reduce((acc, i) => acc + i.amount, 0);

  const totalDraftRevenue = invoices
    .filter((i) => i.status === "draft")
    .reduce((acc, i) => acc + i.amount, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Pendapatan & Invoice"
        description="Catat tagihan DP, pelunasan, atau tambahan per trip/vila dan setujui agar masuk perhitungan laba-rugi."
        actions={
          <Button type="button" onClick={openCreateDialog}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Catat Invoice</span>
          </Button>
        }
      />

      <section
        aria-label="Ringkasan pendapatan invoice"
        className="grid gap-4 sm:grid-cols-3"
      >
        <StatCard
          label="Pendapatan Disetujui"
          value={formatRupiah(totalApprovedRevenue)}
          helper="Invoice berstatus disetujui dan terkirim"
          Icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Menunggu Persetujuan"
          value={formatRupiah(totalDraftRevenue)}
          helper="Invoice masih berstatus draf"
          Icon={Clock}
          tone={totalDraftRevenue > 0 ? "warning" : "default"}
        />
        <StatCard
          label="Total Invoice"
          value={invoices.length}
          helper="Seluruh tagihan tercatat"
          Icon={FileText}
          tone="primary"
        />
      </section>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className="text-base">Daftar Invoice</CardTitle>
          <CardDescription>
            Invoice berstatus draf perlu disetujui terlebih dahulu sebelum
            diunduh sebagai PDF dan dihitung sebagai pendapatan.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {invoices.length === 0 ? (
            <div className="p-6">
              <EmptyState
                Icon={Receipt}
                title="Belum ada invoice yang dicatat"
                description="Catat tagihan DP, pelunasan, atau tambahan untuk mulai memantau pendapatan per trip dan vila."
                action={
                  <Button type="button" onClick={openCreateDialog}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Catat Invoice</span>
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="px-5">Tanggal</TableHead>
                    <TableHead className="px-5">Trip / Vila</TableHead>
                    <TableHead className="px-5">Klien</TableHead>
                    <TableHead className="px-5">Jenis</TableHead>
                    <TableHead className="px-5 text-right">Nominal</TableHead>
                    <TableHead className="px-5">Status</TableHead>
                    <TableHead className="px-5 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="px-5 text-muted-foreground">
                        {formatDateId(inv.issued_date)}
                      </TableCell>
                      <TableCell className="px-5 font-medium text-foreground">
                        {inv.cost_centers?.code ?? "-"}
                      </TableCell>
                      <TableCell className="whitespace-normal px-5">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium text-foreground">
                            {inv.client_name}
                          </span>
                          {inv.notes && (
                            <span className="text-xs text-muted-foreground">
                              {inv.notes}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-5 text-muted-foreground">
                        {INVOICE_TYPE_LABELS[inv.type]}
                      </TableCell>
                      <TableCell className="px-5 text-right font-medium tabular-nums text-foreground">
                        {formatRupiah(inv.amount)}
                      </TableCell>
                      <TableCell className="px-5">
                        <Badge
                          variant="outline"
                          className={cn(STATUS_BADGE_STYLES[inv.status])}
                        >
                          {INVOICE_STATUS_LABELS[inv.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {inv.status === "draft" && (
                            <>
                              <span
                                title="Setujui invoice terlebih dahulu untuk mengunduh PDF"
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground"
                              >
                                <Lock className="size-3" aria-hidden="true" />
                                <span>PDF</span>
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isPending}
                                onClick={() =>
                                  setPendingTransition({
                                    invoice: inv,
                                    nextStatus: "approved",
                                  })
                                }
                                className="bg-success text-white hover:bg-success/90"
                              >
                                <CheckCircle2
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Setujui</span>
                              </Button>
                            </>
                          )}
                          {(inv.status === "approved" ||
                            inv.status === "sent") && (
                            <Button asChild variant="outline" size="sm">
                              <a href={`/api/invoices/${inv.id}/pdf`}>
                                <Download
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Unduh PDF</span>
                              </a>
                            </Button>
                          )}
                          {inv.status === "approved" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isPending}
                              onClick={() =>
                                setPendingTransition({
                                  invoice: inv,
                                  nextStatus: "sent",
                                })
                              }
                            >
                              <Send className="size-3.5" aria-hidden="true" />
                              <span>Tandai Terkirim</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog Catat Invoice Baru */}
      <Dialog
        open={createDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) setCreateDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat Invoice Baru</DialogTitle>
            <DialogDescription>
              Invoice berstatus draf perlu disetujui sebelum dihitung sebagai
              pendapatan pada laporan laba-rugi.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {costCenters.length === 0 && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>
                  Belum ada trip atau vila aktif. Tambahkan trip atau vila di
                  menu Pengaturan terlebih dahulu.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="inv-cost-center">Trip atau Vila</Label>
                <Select
                  value={costCenterId}
                  onValueChange={setCostCenterId}
                  disabled={isPending || costCenters.length === 0}
                >
                  <SelectTrigger id="inv-cost-center" className="w-full">
                    <SelectValue placeholder="Pilih trip atau vila" />
                  </SelectTrigger>
                  <SelectContent>
                    {costCenters.map((cc) => (
                      <SelectItem key={cc.id} value={cc.id}>
                        {cc.code} — {cc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="inv-type">Jenis Tagihan</Label>
                <Select
                  value={type}
                  onValueChange={(val) => setType(val as InvoiceType)}
                  disabled={isPending}
                >
                  <SelectTrigger id="inv-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dp">DP (Uang Muka)</SelectItem>
                    <SelectItem value="settlement">Pelunasan</SelectItem>
                    <SelectItem value="addon">Add-on / Tambahan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="inv-client">Nama Klien / Tamu</Label>
              <Input
                id="inv-client"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Contoh: Keluarga Andi"
                disabled={isPending}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="inv-amount">Nominal Tagihan</Label>
                <RupiahInput
                  id="inv-amount"
                  value={amount}
                  onChange={setAmount}
                  required
                  disabled={isPending}
                  placeholder="5.000.000"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="inv-date">Tanggal Terbit</Label>
                <Input
                  id="inv-date"
                  type="date"
                  required
                  value={issuedDate}
                  onChange={(e) => setIssuedDate(e.target.value)}
                  disabled={isPending}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="inv-notes">Catatan (Opsional)</Label>
              <Textarea
                id="inv-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Mis. DP 50% paket 4 hari"
                rows={2}
                disabled={isPending}
              />
            </div>

            {formError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateDialogOpen(false)}
                disabled={isPending}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={isPending || costCenters.length === 0}
              >
                {isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="size-4" aria-hidden="true" />
                )}
                <span>
                  {isPending ? "Menyimpan…" : "Simpan sebagai Draf"}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Perubahan Status Invoice */}
      <ConfirmDialog
        open={pendingTransition !== null}
        onOpenChange={(open) => {
          if (!open) setPendingTransition(null);
        }}
        title={
          pendingTransition?.nextStatus === "approved"
            ? "Setujui Invoice?"
            : "Tandai Terkirim ke Klien?"
        }
        description={
          pendingTransition?.nextStatus === "approved"
            ? `Invoice untuk ${pendingTransition.invoice.client_name} sebesar ${formatRupiah(pendingTransition.invoice.amount)} akan disetujui dan masuk ke perhitungan pendapatan.`
            : pendingTransition
              ? `Invoice untuk ${pendingTransition.invoice.client_name} sebesar ${formatRupiah(pendingTransition.invoice.amount)} akan ditandai sudah terkirim ke klien.`
              : ""
        }
        confirmLabel={
          pendingTransition?.nextStatus === "approved"
            ? "Ya, Setujui"
            : "Ya, Tandai Terkirim"
        }
        isPending={isPending}
        onConfirm={confirmTransition}
      />
    </div>
  );
}

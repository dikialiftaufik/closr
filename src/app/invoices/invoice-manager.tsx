"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Download, Lock, PlusCircle, Send } from "lucide-react";
import {
  createInvoiceAction,
  transitionInvoiceStatusAction,
} from "@/app/actions/m4-actions";
import { RupiahInput } from "@/components/rupiah-input";
import type { CostCenterRow, InvoiceRow, InvoiceType } from "@/db/types";
import { formatDateId, formatRupiah } from "@/lib/format";
import { INVOICE_STATUS_LABELS, INVOICE_TYPE_LABELS } from "@/lib/labels";

interface InvoiceManagerProps {
  costCenters: Pick<CostCenterRow, "id" | "code" | "name" | "type">[];
  invoices: InvoiceRow[];
}

const STATUS_BADGE_STYLES = {
  draft: "border-slate-300 bg-slate-100 text-slate-700",
  approved: "border-emerald-200 bg-emerald-50 text-success",
  sent: "border-blue-200 bg-blue-50 text-primary",
} as const;

export function InvoiceManager({ costCenters, invoices }: InvoiceManagerProps) {
  const [costCenterId, setCostCenterId] = useState(costCenters[0]?.id ?? "");
  const [type, setType] = useState<InvoiceType>("dp");
  const [clientName, setClientName] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [issuedDate, setIssuedDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!costCenterId) {
      setErrorMsg("Pilih trip atau vila terlebih dahulu.");
      return;
    }
    if (!amount || amount <= 0) {
      setErrorMsg("Masukkan nominal invoice lebih dari Rp0.");
      return;
    }

    startTransition(async () => {
      const res = await createInvoiceAction({
        costCenterId,
        type,
        clientName,
        amount,
        issuedDate,
        notes: notes.trim() || null,
      });

      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal mencatat invoice.");
        return;
      }

      setClientName("");
      setAmount(null);
      setNotes("");
      setSuccessMsg("Invoice berhasil dicatat sebagai draf.");
    });
  }

  function handleTransition(
    invoiceId: string,
    nextStatus: "approved" | "sent",
  ) {
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await transitionInvoiceStatusAction({ invoiceId, nextStatus });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal memperbarui status invoice.");
        return;
      }
      setSuccessMsg(
        nextStatus === "approved"
          ? "Invoice disetujui dan masuk perhitungan pendapatan."
          : "Invoice ditandai sudah terkirim ke klien.",
      );
    });
  }

  const totalApprovedRevenue = invoices
    .filter((i) => i.status === "approved" || i.status === "sent")
    .reduce((acc, i) => acc + i.amount, 0);

  const totalDraftRevenue = invoices
    .filter((i) => i.status === "draft")
    .reduce((acc, i) => acc + i.amount, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">
            Pendapatan Disetujui
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-success">
            {formatRupiah(totalApprovedRevenue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">
            Menunggu Persetujuan (Draf)
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {formatRupiah(totalDraftRevenue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-4">
          <p className="text-xs font-medium text-slate-600">Total Invoice</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {invoices.length}
          </p>
        </div>
      </div>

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

      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <h2 className="text-base font-semibold text-foreground">
          Catat Invoice Baru
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Invoice berstatus draf perlu disetujui sebelum dihitung sebagai pendapatan pada laporan laba-rugi.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label
              htmlFor="inv-cost-center"
              className="block text-xs font-medium text-slate-700"
            >
              Trip atau Vila
            </label>
            <select
              id="inv-cost-center"
              value={costCenterId}
              onChange={(e) => setCostCenterId(e.target.value)}
              required
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              {costCenters.length === 0 ? (
                <option value="">Belum ada trip/vila</option>
              ) : (
                costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.code} — {cc.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="inv-type"
              className="block text-xs font-medium text-slate-700"
            >
              Jenis Tagihan
            </label>
            <select
              id="inv-type"
              value={type}
              onChange={(e) => setType(e.target.value as InvoiceType)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              <option value="dp">DP (Uang Muka)</option>
              <option value="settlement">Pelunasan</option>
              <option value="addon">Add-on / Tambahan</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="inv-client"
              className="block text-xs font-medium text-slate-700"
            >
              Nama Klien / Tamu
            </label>
            <input
              id="inv-client"
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Contoh: Keluarga Andi"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            />
          </div>

          <div>
            <label
              htmlFor="inv-amount"
              className="block text-xs font-medium text-slate-700"
            >
              Nominal Tagihan
            </label>
            <div className="mt-1">
              <RupiahInput
                id="inv-amount"
                value={amount}
                onChange={setAmount}
                required
                placeholder="5.000.000"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="inv-date"
              className="block text-xs font-medium text-slate-700"
            >
              Tanggal Terbit
            </label>
            <input
              id="inv-date"
              type="date"
              required
              value={issuedDate}
              onChange={(e) => setIssuedDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            />
          </div>

          <div>
            <label
              htmlFor="inv-notes"
              className="block text-xs font-medium text-slate-700"
            >
              Catatan (Opsional)
            </label>
            <input
              id="inv-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Mis. DP 50% paket 4 hari"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={isPending || costCenters.length === 0}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>{isPending ? "Menyimpan..." : "Simpan sebagai Draf"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-surface">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-semibold text-foreground">
            Daftar Invoice
          </h2>
        </div>

        {invoices.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-600">
            Belum ada invoice yang dicatat. Gunakan formulir di atas untuk menambahkan pendapatan trip atau vila.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Trip / Vila</th>
                  <th className="px-4 py-3">Klien</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {formatDateId(inv.issued_date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-foreground">
                      {inv.cost_centers?.code ?? "-"}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{inv.client_name}</p>
                      {inv.notes && (
                        <p className="text-xs text-slate-500">{inv.notes}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {INVOICE_TYPE_LABELS[inv.type]}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-foreground">
                      {formatRupiah(inv.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[inv.status]}`}
                      >
                        {INVOICE_STATUS_LABELS[inv.status]}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {inv.status === "draft" && (
                          <>
                            <span
                              title="Setujui invoice terlebih dahulu untuk mengunduh PDF"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-400"
                            >
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              <span>PDF</span>
                            </span>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleTransition(inv.id, "approved")}
                              className="inline-flex items-center gap-1.5 rounded-md bg-success px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-success/90 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Setujui</span>
                            </button>
                          </>
                        )}
                        {(inv.status === "approved" || inv.status === "sent") && (
                          <a
                            href={`/api/invoices/${inv.id}/pdf`}
                            className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-blue-50/70 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-blue-100/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Unduh PDF</span>
                          </a>
                        )}
                        {inv.status === "approved" && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(inv.id, "sent")}
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-slate-50 disabled:opacity-60"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Tandai Terkirim</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

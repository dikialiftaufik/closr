"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Building,
  CheckCircle2,
  PlusCircle,
  Save,
  Sliders,
  Tag,
  Users,
} from "lucide-react";
import {
  createCostCenterAction,
  updateAuditThresholdsAction,
  upsertReferencePriceAction,
  upsertStaffAction,
} from "@/app/actions/m6-actions";
import { RupiahInput } from "@/components/rupiah-input";
import type { CostCenterRow, OrganizationSettings } from "@/db/types";
import { formatDateId, formatRupiah } from "@/lib/format";

interface StaffItem {
  id: string;
  name: string;
  phone: string;
  telegram_user_id: string | null;
  active_cost_center_id: string | null;
  is_active: boolean;
  consent_at: string | null;
}

interface ReferencePriceItem {
  id: string;
  normalized_name: string;
  unit: string;
  price: number;
  valid_from: string;
}

interface CoaItem {
  id: string;
  code: string;
  name: string;
  category: string;
}

interface MemberItem {
  id: string;
  full_name: string;
  role: "owner" | "finance";
  phone: string | null;
}

interface SettingsManagerProps {
  isOwner: boolean;
  staffList: StaffItem[];
  costCenters: Array<
    Pick<
      CostCenterRow,
      "id" | "type" | "code" | "name" | "start_date" | "end_date" | "is_active"
    >
  >;
  referencePrices: ReferencePriceItem[];
  coaList: CoaItem[];
  members: MemberItem[];
  initialSettings: OrganizationSettings;
}

export function SettingsManager({
  isOwner,
  staffList,
  costCenters,
  referencePrices,
  coaList,
  members,
  initialSettings,
}: SettingsManagerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Staff form
  const [editingStaffId, setEditingStaffId] = useState<string | undefined>(
    undefined,
  );
  const [staffName, setStaffName] = useState("");
  const [staffPhone, setStaffPhone] = useState("");
  const [staffTelegramId, setStaffTelegramId] = useState("");
  const [staffCostCenterId, setStaffCostCenterId] = useState("");
  const [staffActive, setStaffActive] = useState(true);
  const [staffReason, setStaffReason] = useState("");

  // Cost center form
  const [ccType, setCcType] = useState<"trip" | "villa">("trip");
  const [ccCode, setCcCode] = useState("");
  const [ccName, setCcName] = useState("");
  const [ccStartDate, setCcStartDate] = useState("");
  const [ccEndDate, setCcEndDate] = useState("");
  const [ccReason, setCcReason] = useState("");

  // Reference price form
  const [rpName, setRpName] = useState("");
  const [rpUnit, setRpUnit] = useState("galon");
  const [rpPrice, setRpPrice] = useState<number | null>(null);
  const [rpValidFrom, setRpValidFrom] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [rpReason, setRpReason] = useState("");

  // Audit thresholds form
  const [settings, setSettings] = useState<OrganizationSettings>(initialSettings);
  const [thresholdReason, setThresholdReason] = useState("");

  function loadStaffForEdit(staff: StaffItem) {
    setEditingStaffId(staff.id);
    setStaffName(staff.name);
    setStaffPhone(staff.phone);
    setStaffTelegramId(staff.telegram_user_id ?? "");
    setStaffCostCenterId(staff.active_cost_center_id ?? "");
    setStaffActive(staff.is_active);
    setStaffReason("");
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function resetStaffForm() {
    setEditingStaffId(undefined);
    setStaffName("");
    setStaffPhone("");
    setStaffTelegramId("");
    setStaffCostCenterId("");
    setStaffActive(true);
    setStaffReason("");
  }

  function handleSaveStaff(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await upsertStaffAction({
        staffId: editingStaffId,
        name: staffName,
        phone: staffPhone,
        telegramUserId: staffTelegramId.trim() || null,
        activeCostCenterId: staffCostCenterId || null,
        isActive: staffActive,
        reason: staffReason,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal menyimpan data staf.");
        return;
      }
      resetStaffForm();
      setSuccessMsg("Data staf lapangan berhasil disimpan ke jejak audit.");
      router.refresh();
    });
  }

  function handleCreateCostCenter(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await createCostCenterAction({
        type: ccType,
        code: ccCode,
        name: ccName,
        startDate: ccStartDate || null,
        endDate: ccEndDate || null,
        reason: ccReason,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal menambah trip/vila.");
        return;
      }
      setCcCode("");
      setCcName("");
      setCcStartDate("");
      setCcEndDate("");
      setCcReason("");
      setSuccessMsg("Trip/vila baru berhasil ditambahkan.");
      router.refresh();
    });
  }

  function handleSaveRefPrice(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!rpPrice || rpPrice <= 0) {
      setErrorMsg("Masukkan harga acuan lebih dari Rp0.");
      return;
    }
    startTransition(async () => {
      const res = await upsertReferencePriceAction({
        itemName: rpName,
        unit: rpUnit,
        price: rpPrice,
        validFrom: rpValidFrom,
        reason: rpReason,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal menyimpan harga acuan.");
        return;
      }
      setRpName("");
      setRpPrice(null);
      setRpReason("");
      setSuccessMsg("Harga acuan berhasil ditambahkan.");
      router.refresh();
    });
  }

  function handleSaveThresholds(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    startTransition(async () => {
      const res = await updateAuditThresholdsAction({
        settings,
        reason: thresholdReason,
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? "Gagal menyimpan ambang audit.");
        return;
      }
      setThresholdReason("");
      setSuccessMsg("Ambang aturan audit berhasil diperbarui.");
      router.refresh();
    });
  }

  const ccCodeMap = new Map(costCenters.map((c) => [c.id, c.code]));

  return (
    <div className="space-y-6">
      {!isOwner && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
          Mode baca saja: hanya Pemilik Usaha yang dapat mengubah staf, trip/vila, harga acuan, atau ambang audit.
        </div>
      )}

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
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 1. Staf Lapangan */}
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">
            Staf Lapangan ({staffList.length})
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Staf yang terdaftar bisa mengirim foto nota, PDF, voice note, atau teks langsung lewat chat tanpa akun dashboard.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-3 py-2.5">Nama</th>
                <th className="px-3 py-2.5">No. Telepon</th>
                <th className="px-3 py-2.5">ID Telegram</th>
                <th className="px-3 py-2.5">Trip / Vila Aktif</th>
                <th className="px-3 py-2.5">Status</th>
                {isOwner && <th className="px-3 py-2.5 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffList.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2.5 font-medium text-foreground">
                    {s.name}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-700">
                    {s.phone}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums text-slate-700">
                    {s.telegram_user_id ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">
                    {s.active_cost_center_id
                      ? (ccCodeMap.get(s.active_cost_center_id) ?? "—")
                      : "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        s.is_active
                          ? "bg-emerald-50 text-success"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {s.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  {isOwner && (
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => loadStaffForEdit(s)}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Ubah
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isOwner && (
          <form
            onSubmit={handleSaveStaff}
            className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label
                htmlFor="staff-name"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Staf
              </label>
              <input
                id="staff-name"
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Contoh: Agus Pratama"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="staff-phone"
                className="block text-xs font-medium text-slate-700"
              >
                Nomor Telepon (628...)
              </label>
              <input
                id="staff-phone"
                type="text"
                required
                value={staffPhone}
                onChange={(e) => setStaffPhone(e.target.value)}
                placeholder="6281200000109"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="staff-tg"
                className="block text-xs font-medium text-slate-700"
              >
                ID Telegram (opsional)
              </label>
              <input
                id="staff-tg"
                type="text"
                value={staffTelegramId}
                onChange={(e) => setStaffTelegramId(e.target.value)}
                placeholder="Contoh: 123456789"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="staff-cc"
                className="block text-xs font-medium text-slate-700"
              >
                Penugasan Trip / Vila Aktif
              </label>
              <select
                id="staff-cc"
                value={staffCostCenterId}
                onChange={(e) => setStaffCostCenterId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground"
              >
                <option value="">— Tanpa penugasan tetap —</option>
                {costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.code} — {cc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="staff-reason"
                className="block text-xs font-medium text-slate-700"
              >
                Alasan Perubahan (wajib)
              </label>
              <input
                id="staff-reason"
                type="text"
                required
                value={staffReason}
                onChange={(e) => setStaffReason(e.target.value)}
                placeholder="Contoh: Daftarkan tour leader baru untuk trip Bali"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>

            <div className="flex items-end gap-3">
              <label className="inline-flex items-center gap-2 pb-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={staffActive}
                  onChange={(e) => setStaffActive(e.target.checked)}
                />
                Aktif
              </label>
            </div>

            <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {editingStaffId ? "Simpan Perubahan Staf" : "Tambah Staf Baru"}
                </span>
              </button>
              {editingStaffId && (
                <button
                  type="button"
                  onClick={resetStaffForm}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal Ubah
                </button>
              )}
            </div>
          </form>
        )}
      </section>

      {/* 2. Trip & Vila */}
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex items-center gap-2">
          <Building className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">
            Daftar Trip & Vila ({costCenters.length})
          </h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-3 py-2.5">Kode</th>
                <th className="px-3 py-2.5">Nama</th>
                <th className="px-3 py-2.5">Jenis</th>
                <th className="px-3 py-2.5">Periode Trip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {costCenters.map((cc) => (
                <tr key={cc.id}>
                  <td className="px-3 py-2.5 font-mono text-xs font-semibold text-foreground">
                    {cc.code}
                  </td>
                  <td className="px-3 py-2.5 text-foreground">{cc.name}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {cc.type === "villa" ? "Vila" : "Trip"}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {cc.start_date && cc.end_date
                      ? `${formatDateId(cc.start_date)} – ${formatDateId(cc.end_date)}`
                      : "Bulanan / Berjalan"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isOwner && (
          <form
            onSubmit={handleCreateCostCenter}
            className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label
                htmlFor="cc-type"
                className="block text-xs font-medium text-slate-700"
              >
                Jenis
              </label>
              <select
                id="cc-type"
                value={ccType}
                onChange={(e) => setCcType(e.target.value as "trip" | "villa")}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-foreground"
              >
                <option value="trip">Trip</option>
                <option value="villa">Vila</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="cc-code"
                className="block text-xs font-medium text-slate-700"
              >
                Kode Unik
              </label>
              <input
                id="cc-code"
                type="text"
                required
                value={ccCode}
                onChange={(e) => setCcCode(e.target.value)}
                placeholder="BALI-015"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="cc-name"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Trip / Vila
              </label>
              <input
                id="cc-name"
                type="text"
                required
                value={ccName}
                onChange={(e) => setCcName(e.target.value)}
                placeholder="Trip Nusa Penida 2H1M"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="cc-start"
                className="block text-xs font-medium text-slate-700"
              >
                Tanggal Mulai (opsional)
              </label>
              <input
                id="cc-start"
                type="date"
                value={ccStartDate}
                onChange={(e) => setCcStartDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="cc-end"
                className="block text-xs font-medium text-slate-700"
              >
                Tanggal Selesai (opsional)
              </label>
              <input
                id="cc-end"
                type="date"
                value={ccEndDate}
                onChange={(e) => setCcEndDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="cc-reason"
                className="block text-xs font-medium text-slate-700"
              >
                Alasan (wajib)
              </label>
              <input
                id="cc-reason"
                type="text"
                required
                value={ccReason}
                onChange={(e) => setCcReason(e.target.value)}
                placeholder="Pembukaan jadwal trip baru"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
              >
                <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tambah Trip / Vila</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 3. Harga Acuan (M-01 / M-02) */}
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex items-center gap-2">
          <Tag className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">
            Harga Acuan ({referencePrices.length})
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Dipakai aturan audit markup (M-01 & M-02) sebagai pembanding harga wajar per satuan barang.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="px-3 py-2.5">Item (Normalisasi)</th>
                <th className="px-3 py-2.5">Satuan</th>
                <th className="px-3 py-2.5 text-right">Harga Acuan</th>
                <th className="px-3 py-2.5">Berlaku Mulai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {referencePrices.map((rp) => (
                <tr key={rp.id}>
                  <td className="px-3 py-2.5 font-medium text-foreground">
                    {rp.normalized_name}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{rp.unit}</td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums text-foreground">
                    {formatRupiah(Number(rp.price))}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    {formatDateId(rp.valid_from)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isOwner && (
          <form
            onSubmit={handleSaveRefPrice}
            className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div>
              <label
                htmlFor="rp-name"
                className="block text-xs font-medium text-slate-700"
              >
                Nama Barang
              </label>
              <input
                id="rp-name"
                type="text"
                required
                value={rpName}
                onChange={(e) => setRpName(e.target.value)}
                placeholder="Air galon"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="rp-unit"
                className="block text-xs font-medium text-slate-700"
              >
                Satuan
              </label>
              <input
                id="rp-unit"
                type="text"
                required
                value={rpUnit}
                onChange={(e) => setRpUnit(e.target.value)}
                placeholder="galon / liter / kotak"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div>
              <label
                htmlFor="rp-price"
                className="block text-xs font-medium text-slate-700"
              >
                Harga Acuan (Rupiah)
              </label>
              <div className="mt-1">
                <RupiahInput
                  id="rp-price"
                  value={rpPrice}
                  onChange={setRpPrice}
                  required
                  placeholder="20.000"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="rp-valid"
                className="block text-xs font-medium text-slate-700"
              >
                Berlaku Mulai
              </label>
              <input
                id="rp-valid"
                type="date"
                required
                value={rpValidFrom}
                onChange={(e) => setRpValidFrom(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="rp-reason"
                className="block text-xs font-medium text-slate-700"
              >
                Alasan Perubahan (wajib)
              </label>
              <input
                id="rp-reason"
                type="text"
                required
                value={rpReason}
                onChange={(e) => setRpReason(e.target.value)}
                placeholder="Penyesuaian harga acuan supplier Bali"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
              >
                <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Simpan Harga Acuan</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 4. Ambang Aturan Audit */}
      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">
            Ambang Aturan Audit
          </h2>
        </div>

        <form
          onSubmit={handleSaveThresholds}
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div>
            <label
              htmlFor="th-markup-warn"
              className="block text-xs font-medium text-slate-700"
            >
              Markup Perlu Cek (%)
            </label>
            <input
              id="th-markup-warn"
              type="number"
              disabled={!isOwner}
              value={settings.markup_warn_pct}
              onChange={(e) =>
                setSettings({ ...settings, markup_warn_pct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-foreground disabled:bg-slate-50"
            />
          </div>
          <div>
            <label
              htmlFor="th-markup-red"
              className="block text-xs font-medium text-slate-700"
            >
              Markup Risiko Tinggi (%)
            </label>
            <input
              id="th-markup-red"
              type="number"
              disabled={!isOwner}
              value={settings.markup_red_pct}
              onChange={(e) =>
                setSettings({ ...settings, markup_red_pct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-foreground disabled:bg-slate-50"
            />
          </div>
          <div>
            <label
              htmlFor="th-markup-min"
              className="block text-xs font-medium text-slate-700"
            >
              Selisih Minimal Markup (Rp)
            </label>
            <input
              id="th-markup-min"
              type="number"
              disabled={!isOwner}
              value={settings.markup_min_diff_idr}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  markup_min_diff_idr: Number(e.target.value),
                })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-foreground disabled:bg-slate-50"
            />
          </div>
          <div>
            <label
              htmlFor="th-budget-warn"
              className="block text-xs font-medium text-slate-700"
            >
              Anggaran Perlu Cek (%)
            </label>
            <input
              id="th-budget-warn"
              type="number"
              disabled={!isOwner}
              value={settings.budget_warn_pct}
              onChange={(e) =>
                setSettings({ ...settings, budget_warn_pct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-foreground disabled:bg-slate-50"
            />
          </div>
          <div>
            <label
              htmlFor="th-budget-red"
              className="block text-xs font-medium text-slate-700"
            >
              Anggaran Risiko Tinggi (%)
            </label>
            <input
              id="th-budget-red"
              type="number"
              disabled={!isOwner}
              value={settings.budget_red_pct}
              onChange={(e) =>
                setSettings({ ...settings, budget_red_pct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-foreground disabled:bg-slate-50"
            />
          </div>
          <div>
            <label
              htmlFor="th-high-value"
              className="block text-xs font-medium text-slate-700"
            >
              Batas Nominal Besar Q-07 (Rp)
            </label>
            <input
              id="th-high-value"
              type="number"
              disabled={!isOwner}
              value={settings.high_value_threshold_idr}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  high_value_threshold_idr: Number(e.target.value),
                })
              }
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm tabular-nums text-foreground disabled:bg-slate-50"
            />
          </div>

          {isOwner && (
            <>
              <div className="sm:col-span-2 lg:col-span-3">
                <label
                  htmlFor="th-reason"
                  className="block text-xs font-medium text-slate-700"
                >
                  Alasan Perubahan Ambang (wajib)
                </label>
                <input
                  id="th-reason"
                  type="text"
                  required
                  value={thresholdReason}
                  onChange={(e) => setThresholdReason(e.target.value)}
                  placeholder="Contoh: Penyesuaian batas nominal tinggi musim liburan"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Simpan Ambang Audit</span>
                </button>
              </div>
            </>
          )}
        </form>
      </section>

      {/* 5. Pengguna Dashboard & Kode Akun (COA) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-surface p-5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">
              Pengguna Dashboard ({members.length})
            </h2>
          </div>
          <ul className="mt-3 divide-y divide-slate-100 text-xs sm:text-sm">
            {members.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <p className="font-medium text-foreground">{m.full_name}</p>
                  {m.phone && (
                    <p className="text-xs text-slate-500">{m.phone}</p>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {m.role === "owner" ? "Pemilik Usaha" : "Admin Keuangan"}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-surface p-5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">
              Kode Akun / COA ({coaList.length})
            </h2>
          </div>
          <ul className="mt-3 divide-y divide-slate-100 text-xs sm:text-sm">
            {coaList.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <span className="font-mono text-xs font-semibold text-primary">
                  {c.code}
                </span>
                <span className="flex-1 px-2 font-medium text-foreground">
                  {c.name}
                </span>
                <span className="text-xs text-slate-500">{c.category}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

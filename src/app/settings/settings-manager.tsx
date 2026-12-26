"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Building,
  Info,
  Pencil,
  Plus,
  Save,
  Sliders,
  Tag,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  createCostCenterAction,
  updateAuditThresholdsAction,
  upsertReferencePriceAction,
  upsertStaffAction,
} from "@/app/actions/m6-actions";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

  // Dialog states
  const [staffDialogOpen, setStaffDialogOpen] = useState(false);
  const [ccDialogOpen, setCcDialogOpen] = useState(false);
  const [rpDialogOpen, setRpDialogOpen] = useState(false);
  const [confirmThresholdOpen, setConfirmThresholdOpen] = useState(false);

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

  function openNewStaffDialog() {
    setEditingStaffId(undefined);
    setStaffName("");
    setStaffPhone("");
    setStaffTelegramId("");
    setStaffCostCenterId("");
    setStaffActive(true);
    setStaffReason("");
    setStaffDialogOpen(true);
  }

  function openEditStaffDialog(staff: StaffItem) {
    setEditingStaffId(staff.id);
    setStaffName(staff.name);
    setStaffPhone(staff.phone);
    setStaffTelegramId(staff.telegram_user_id ?? "");
    setStaffCostCenterId(staff.active_cost_center_id ?? "");
    setStaffActive(staff.is_active);
    setStaffReason("");
    setStaffDialogOpen(true);
  }

  function handleSaveStaff(e: React.FormEvent) {
    e.preventDefault();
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
        toast.error(res.error ?? "Gagal menyimpan data staf.");
        return;
      }
      setStaffDialogOpen(false);
      setEditingStaffId(undefined);
      toast.success("Data staf lapangan berhasil disimpan ke jejak audit.");
      router.refresh();
    });
  }

  function openNewCcDialog() {
    setCcType("trip");
    setCcCode("");
    setCcName("");
    setCcStartDate("");
    setCcEndDate("");
    setCcReason("");
    setCcDialogOpen(true);
  }

  function handleCreateCostCenter(e: React.FormEvent) {
    e.preventDefault();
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
        toast.error(res.error ?? "Gagal menambah trip/vila.");
        return;
      }
      setCcDialogOpen(false);
      setCcCode("");
      setCcName("");
      setCcStartDate("");
      setCcEndDate("");
      setCcReason("");
      toast.success("Trip/vila baru berhasil ditambahkan.");
      router.refresh();
    });
  }

  function openNewRefPriceDialog() {
    setRpName("");
    setRpUnit("galon");
    setRpPrice(null);
    setRpValidFrom(new Date().toISOString().slice(0, 10));
    setRpReason("");
    setRpDialogOpen(true);
  }

  function handleSaveRefPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!rpPrice || rpPrice <= 0) {
      toast.error("Masukkan harga acuan lebih dari Rp0.");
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
        toast.error(res.error ?? "Gagal menyimpan harga acuan.");
        return;
      }
      setRpDialogOpen(false);
      setRpName("");
      setRpPrice(null);
      setRpReason("");
      toast.success("Harga acuan berhasil ditambahkan.");
      router.refresh();
    });
  }

  function handleThresholdSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!thresholdReason.trim()) {
      toast.error("Alasan perubahan ambang audit wajib diisi.");
      return;
    }
    setConfirmThresholdOpen(true);
  }

  function handleConfirmSaveThresholds() {
    startTransition(async () => {
      const res = await updateAuditThresholdsAction({
        settings,
        reason: thresholdReason,
      });
      if (!res.ok) {
        setConfirmThresholdOpen(false);
        toast.error(res.error ?? "Gagal menyimpan ambang audit.");
        return;
      }
      setConfirmThresholdOpen(false);
      setThresholdReason("");
      toast.success("Ambang aturan audit berhasil diperbarui.");
      router.refresh();
    });
  }

  const ccCodeMap = new Map(costCenters.map((c) => [c.id, c.code]));

  return (
    <div className="flex flex-col gap-6">
      {!isOwner && (
        <Alert className="border-border bg-muted/50">
          <Info className="size-4 text-muted-foreground" aria-hidden="true" />
          <AlertDescription className="text-xs">
            Mode baca saja: hanya Pemilik Usaha yang dapat mengubah staf, trip/vila, harga acuan, atau ambang audit.
          </AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="staff" className="w-full gap-5">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-fit">
          <TabsTrigger value="staff" className="gap-1.5 px-3 py-1.5">
            <Users className="size-3.5" aria-hidden="true" />
            <span>Staf &amp; Pengguna</span>
          </TabsTrigger>
          <TabsTrigger value="cost-centers" className="gap-1.5 px-3 py-1.5">
            <Building className="size-3.5" aria-hidden="true" />
            <span>Trip &amp; Vila</span>
          </TabsTrigger>
          <TabsTrigger value="pricing-coa" className="gap-1.5 px-3 py-1.5">
            <Tag className="size-3.5" aria-hidden="true" />
            <span>Harga Acuan &amp; COA</span>
          </TabsTrigger>
          <TabsTrigger value="thresholds" className="gap-1.5 px-3 py-1.5">
            <Sliders className="size-3.5" aria-hidden="true" />
            <span>Ambang Audit</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Staf & Pengguna */}
        <TabsContent value="staff" className="flex flex-col gap-6">
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Users className="size-4 text-primary" aria-hidden="true" />
                    <span>Staf Lapangan ({staffList.length})</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Staf yang terdaftar bisa mengirim foto nota, PDF, voice note, atau teks langsung lewat chat tanpa akun dashboard.
                  </CardDescription>
                </div>

                {isOwner && (
                  <Button type="button" size="sm" onClick={openNewStaffDialog}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Tambah Staf</span>
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {staffList.length === 0 ? (
                <EmptyState
                  Icon={Users}
                  title="Belum ada staf lapangan"
                  description="Tambahkan staf lapangan agar pengiriman nota dari chat dapat dikenali otomatis."
                  action={
                    isOwner ? (
                      <Button size="sm" onClick={openNewStaffDialog}>
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Tambah Staf</span>
                      </Button>
                    ) : undefined
                  }
                  className="rounded-none border-0 py-12"
                />
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Nama
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        No. Telepon
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        ID Telegram
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Trip / Vila Aktif
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Status
                      </TableHead>
                      {isOwner && (
                        <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                          Aksi
                        </TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {staffList.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="px-4 py-3 font-medium text-foreground">
                          {s.name}
                        </TableCell>
                        <TableCell className="px-4 py-3 tabular-nums text-foreground/85">
                          {s.phone}
                        </TableCell>
                        <TableCell className="px-4 py-3 tabular-nums text-muted-foreground">
                          {s.telegram_user_id ?? "—"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-foreground/85">
                          {s.active_cost_center_id ? (
                            <Badge variant="outline" className="font-mono text-xs">
                              {ccCodeMap.get(s.active_cost_center_id) ?? "—"}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          {s.is_active ? (
                            <Badge className="border-emerald-200 bg-success-bg text-success">
                              Aktif
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Nonaktif</Badge>
                          )}
                        </TableCell>
                        {isOwner && (
                          <TableCell className="px-4 py-3 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditStaffDialog(s)}
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              <span>Ubah</span>
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border py-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="size-4 text-primary" aria-hidden="true" />
                <span>Pengguna Dashboard ({members.length})</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Akun yang memiliki akses masuk ke dashboard pengelolaan keuangan.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {members.length === 0 ? (
                <EmptyState
                  Icon={UserCheck}
                  title="Belum ada pengguna dashboard"
                  className="rounded-none border-0 py-10"
                />
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Nama Lengkap
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        No. Telepon
                      </TableHead>
                      <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                        Peran
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className="px-4 py-3 font-medium text-foreground">
                          {m.full_name}
                        </TableCell>
                        <TableCell className="px-4 py-3 tabular-nums text-muted-foreground">
                          {m.phone ?? "—"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          <Badge
                            variant={m.role === "owner" ? "default" : "secondary"}
                          >
                            {m.role === "owner"
                              ? "Pemilik Usaha"
                              : "Admin Keuangan"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Trip & Vila */}
        <TabsContent value="cost-centers" className="flex flex-col gap-6">
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Building className="size-4 text-primary" aria-hidden="true" />
                    <span>Daftar Trip &amp; Vila ({costCenters.length})</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Unit operasional untuk mengelompokkan biaya nota, invoice, dan anggaran.
                  </CardDescription>
                </div>

                {isOwner && (
                  <Button type="button" size="sm" onClick={openNewCcDialog}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Tambah Trip/Vila</span>
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {costCenters.length === 0 ? (
                <EmptyState
                  Icon={Building}
                  title="Belum ada trip atau vila"
                  description="Tambahkan trip atau vila untuk mulai mencatat pengeluaran per unit."
                  action={
                    isOwner ? (
                      <Button size="sm" onClick={openNewCcDialog}>
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Tambah Trip/Vila</span>
                      </Button>
                    ) : undefined
                  }
                  className="rounded-none border-0 py-12"
                />
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Kode
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Nama
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Jenis
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Periode Trip
                      </TableHead>
                      <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                        Status
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {costCenters.map((cc) => (
                      <TableRow key={cc.id}>
                        <TableCell className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                          {cc.code}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 font-medium text-foreground">
                          {cc.name}
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <Badge variant="outline">
                            {cc.type === "villa" ? "Vila" : "Trip"}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-4 py-3 tabular-nums text-muted-foreground">
                          {cc.start_date && cc.end_date
                            ? `${formatDateId(cc.start_date)} – ${formatDateId(cc.end_date)}`
                            : "Bulanan / Berjalan"}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          {cc.is_active ? (
                            <Badge className="border-emerald-200 bg-success-bg text-success">
                              Aktif
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Nonaktif</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Harga Acuan & COA */}
        <TabsContent value="pricing-coa" className="flex flex-col gap-6">
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Tag className="size-4 text-primary" aria-hidden="true" />
                    <span>Harga Acuan ({referencePrices.length})</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Dipakai aturan audit selisih harga (M-01 &amp; M-02) sebagai pembanding harga wajar per satuan barang.
                  </CardDescription>
                </div>

                {isOwner && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={openNewRefPriceDialog}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Tambah Harga Acuan</span>
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {referencePrices.length === 0 ? (
                <EmptyState
                  Icon={Tag}
                  title="Belum ada harga acuan"
                  description="Tambahkan harga acuan barang untuk membantu pengecekan kewajaran harga pada nota."
                  action={
                    isOwner ? (
                      <Button size="sm" onClick={openNewRefPriceDialog}>
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Tambah Harga Acuan</span>
                      </Button>
                    ) : undefined
                  }
                  className="rounded-none border-0 py-12"
                />
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Item (Normalisasi)
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Satuan
                      </TableHead>
                      <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                        Harga Acuan
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Berlaku Mulai
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {referencePrices.map((rp) => (
                      <TableRow key={rp.id}>
                        <TableCell className="px-4 py-3 font-medium text-foreground">
                          {rp.normalized_name}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-muted-foreground">
                          {rp.unit}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right font-medium tabular-nums text-foreground">
                          {formatRupiah(Number(rp.price))}
                        </TableCell>
                        <TableCell className="px-4 py-3 tabular-nums text-muted-foreground">
                          {formatDateId(rp.valid_from)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="border-b border-border py-4">
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="size-4 text-primary" aria-hidden="true" />
                <span>Kode Akun / COA ({coaList.length})</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Daftar akun pembukuan standar untuk pengelompokan kategori transaksi.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-0">
              {coaList.length === 0 ? (
                <EmptyState
                  Icon={BookOpen}
                  title="Belum ada kode akun"
                  className="rounded-none border-0 py-10"
                />
              ) : (
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Kode
                      </TableHead>
                      <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                        Nama Akun
                      </TableHead>
                      <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                        Kategori
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {coaList.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="px-4 py-3 font-mono text-xs font-semibold text-primary">
                          {c.code}
                        </TableCell>
                        <TableCell className="whitespace-normal px-4 py-3 font-medium text-foreground">
                          {c.name}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          <Badge variant="outline">{c.category}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Ambang Audit */}
        <TabsContent value="thresholds" className="flex flex-col gap-6">
          <Card className="gap-4 py-5">
            <CardHeader className="pb-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sliders className="size-4 text-primary" aria-hidden="true" />
                <span>Ambang Aturan Audit (D / M / B / Q)</span>
              </CardTitle>
              <CardDescription className="text-xs">
                Aturan penandaan otomatis saat nota masuk dan saat pemakaian anggaran mendekati batas.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form
                onSubmit={handleThresholdSubmit}
                className="flex flex-col gap-5"
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="th-markup-warn" className="text-xs">
                      Selisih Harga Perlu Cek (%)
                    </Label>
                    <Input
                      id="th-markup-warn"
                      type="number"
                      disabled={!isOwner}
                      value={settings.markup_warn_pct}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          markup_warn_pct: Number(e.target.value),
                        })
                      }
                      className="text-right tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="th-markup-red" className="text-xs">
                      Selisih Harga Risiko Tinggi (%)
                    </Label>
                    <Input
                      id="th-markup-red"
                      type="number"
                      disabled={!isOwner}
                      value={settings.markup_red_pct}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          markup_red_pct: Number(e.target.value),
                        })
                      }
                      className="text-right tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="th-markup-min" className="text-xs">
                      Selisih Minimal Harga Acuan (Rp)
                    </Label>
                    <Input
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
                      className="text-right tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="th-high-value" className="text-xs">
                      Batas Nominal Besar Q-07 (Rp)
                    </Label>
                    <Input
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
                      className="text-right tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="th-budget-warn" className="text-xs">
                      Anggaran Perlu Cek (%)
                    </Label>
                    <Input
                      id="th-budget-warn"
                      type="number"
                      disabled={!isOwner}
                      value={settings.budget_warn_pct}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          budget_warn_pct: Number(e.target.value),
                        })
                      }
                      className="text-right tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="th-budget-red" className="text-xs">
                      Anggaran Risiko Tinggi (%)
                    </Label>
                    <Input
                      id="th-budget-red"
                      type="number"
                      disabled={!isOwner}
                      value={settings.budget_red_pct}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          budget_red_pct: Number(e.target.value),
                        })
                      }
                      className="text-right tabular-nums"
                    />
                  </div>
                </div>

                {isOwner && (
                  <div className="flex flex-col gap-4 border-t border-border pt-4">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="th-reason" className="text-xs">
                        Alasan Perubahan Ambang (wajib)
                      </Label>
                      <Input
                        id="th-reason"
                        type="text"
                        required
                        value={thresholdReason}
                        onChange={(e) => setThresholdReason(e.target.value)}
                        placeholder="Contoh: Penyesuaian batas nominal tinggi musim liburan"
                      />
                    </div>

                    <div>
                      <Button type="submit" disabled={isPending}>
                        <Save className="size-4" aria-hidden="true" />
                        <span>Simpan Ambang Audit</span>
                      </Button>
                    </div>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Dialog: Tambah / Ubah Staf */}
      <Dialog
        open={staffDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) setStaffDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingStaffId ? "Ubah Data Staf Lapangan" : "Tambah Staf Lapangan"}
            </DialogTitle>
            <DialogDescription>
              Staf terdaftar dapat mengirim nota langsung dari WhatsApp atau Telegram.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveStaff} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-name" className="text-xs">
                Nama Staf
              </Label>
              <Input
                id="staff-name"
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Contoh: Agus Pratama"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="staff-phone" className="text-xs">
                  Nomor Telepon (628...)
                </Label>
                <Input
                  id="staff-phone"
                  type="text"
                  required
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="6281200000109"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="staff-tg" className="text-xs">
                  ID Telegram (opsional)
                </Label>
                <Input
                  id="staff-tg"
                  type="text"
                  value={staffTelegramId}
                  onChange={(e) => setStaffTelegramId(e.target.value)}
                  placeholder="Contoh: 123456789"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-cc" className="text-xs">
                Penugasan Trip / Vila Aktif
              </Label>
              <select
                id="staff-cc"
                value={staffCostCenterId}
                onChange={(e) => setStaffCostCenterId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">— Tanpa penugasan tetap —</option>
                {costCenters.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.code} — {cc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-reason" className="text-xs">
                Alasan Perubahan (wajib)
              </Label>
              <Input
                id="staff-reason"
                type="text"
                required
                value={staffReason}
                onChange={(e) => setStaffReason(e.target.value)}
                placeholder="Contoh: Daftarkan tour leader baru untuk trip Bali"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={staffActive}
                onChange={(e) => setStaffActive(e.target.checked)}
                className="size-4 rounded border-input accent-primary"
              />
              <span>Staf berstatus aktif</span>
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setStaffDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isPending}>
                <Save className="size-4" aria-hidden="true" />
                <span>
                  {isPending
                    ? "Menyimpan…"
                    : editingStaffId
                      ? "Simpan Perubahan"
                      : "Tambah Staf"}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Tambah Trip / Vila */}
      <Dialog
        open={ccDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) setCcDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Trip / Vila Baru</DialogTitle>
            <DialogDescription>
              Penambahan unit baru langsung tersedia untuk pengelompokan nota, anggaran, dan laporan.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateCostCenter} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cc-type" className="text-xs">
                  Jenis
                </Label>
                <select
                  id="cc-type"
                  value={ccType}
                  onChange={(e) =>
                    setCcType(e.target.value as "trip" | "villa")
                  }
                  className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <option value="trip">Trip</option>
                  <option value="villa">Vila</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cc-code" className="text-xs">
                  Kode Unik
                </Label>
                <Input
                  id="cc-code"
                  type="text"
                  required
                  value={ccCode}
                  onChange={(e) => setCcCode(e.target.value)}
                  placeholder="BALI-015"
                  className="uppercase"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cc-name" className="text-xs">
                Nama Trip / Vila
              </Label>
              <Input
                id="cc-name"
                type="text"
                required
                value={ccName}
                onChange={(e) => setCcName(e.target.value)}
                placeholder="Trip Nusa Penida 2H1M"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cc-start" className="text-xs">
                  Tanggal Mulai (opsional)
                </Label>
                <Input
                  id="cc-start"
                  type="date"
                  value={ccStartDate}
                  onChange={(e) => setCcStartDate(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cc-end" className="text-xs">
                  Tanggal Selesai (opsional)
                </Label>
                <Input
                  id="cc-end"
                  type="date"
                  value={ccEndDate}
                  onChange={(e) => setCcEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cc-reason" className="text-xs">
                Alasan (wajib)
              </Label>
              <Input
                id="cc-reason"
                type="text"
                required
                value={ccReason}
                onChange={(e) => setCcReason(e.target.value)}
                placeholder="Pembukaan jadwal trip baru"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setCcDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isPending}>
                <Plus className="size-4" aria-hidden="true" />
                <span>{isPending ? "Menyimpan…" : "Tambah Trip / Vila"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Tambah Harga Acuan */}
      <Dialog
        open={rpDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) setRpDialogOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Harga Acuan</DialogTitle>
            <DialogDescription>
              Harga acuan dipakai sebagai pembanding kewajaran harga barang pada nota masuk.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveRefPrice} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rp-name" className="text-xs">
                  Nama Barang
                </Label>
                <Input
                  id="rp-name"
                  type="text"
                  required
                  value={rpName}
                  onChange={(e) => setRpName(e.target.value)}
                  placeholder="Air galon"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rp-unit" className="text-xs">
                  Satuan
                </Label>
                <Input
                  id="rp-unit"
                  type="text"
                  required
                  value={rpUnit}
                  onChange={(e) => setRpUnit(e.target.value)}
                  placeholder="galon / liter / kotak"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rp-price" className="text-xs">
                  Harga Acuan (Rupiah)
                </Label>
                <RupiahInput
                  id="rp-price"
                  value={rpPrice}
                  onChange={setRpPrice}
                  required
                  placeholder="20.000"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rp-valid" className="text-xs">
                  Berlaku Mulai
                </Label>
                <Input
                  id="rp-valid"
                  type="date"
                  required
                  value={rpValidFrom}
                  onChange={(e) => setRpValidFrom(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rp-reason" className="text-xs">
                Alasan Perubahan (wajib)
              </Label>
              <Input
                id="rp-reason"
                type="text"
                required
                value={rpReason}
                onChange={(e) => setRpReason(e.target.value)}
                placeholder="Penyesuaian harga acuan supplier Bali"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setRpDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={isPending}>
                <Save className="size-4" aria-hidden="true" />
                <span>{isPending ? "Menyimpan…" : "Simpan Harga Acuan"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ConfirmDialog: Simpan Perubahan Ambang Audit */}
      <ConfirmDialog
        open={confirmThresholdOpen}
        onOpenChange={setConfirmThresholdOpen}
        title="Simpan Perubahan Ambang Audit?"
        description="Perubahan ambang ini akan memengaruhi penilaian otomatis nota baru serta batas peringatan anggaran perusahaan. Catatan perubahan akan disimpan ke jejak audit."
        confirmLabel="Ya, Simpan Ambang"
        cancelLabel="Batal"
        isPending={isPending}
        onConfirm={handleConfirmSaveThresholds}
      />
    </div>
  );
}

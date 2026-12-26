import {
  CheckCircle2,
  FileSpreadsheet,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { LoginForm } from "./login-form";

interface LoginPageProps {
  searchParams: Promise<{ next?: string }>;
}

const WORKFLOW_STEPS = [
  {
    Icon: MessageSquareText,
    title: "Kirim foto nota lewat chat",
    description: "Staf lapangan cukup foto nota dan sertakan kode trip atau vila.",
  },
  {
    Icon: ShieldCheck,
    title: "Ekstraksi & audit otomatis",
    description:
      "Sistem mendeteksi nota ganda, selisih harga acuan, dan pemakaian anggaran.",
  },
  {
    Icon: FileSpreadsheet,
    title: "Keputusan manusia & laporan siap unduh",
    description:
      "Tim keuangan memutus nota berisiko lalu mengekspor Excel sesuai template.",
  },
] as const;

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-2">
      <section className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="mx-auto flex w-full max-w-md flex-col gap-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-2xs">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-lg font-semibold tracking-tight text-foreground">
                Closr
              </span>
              <span className="text-xs text-muted-foreground">
                Pencatatan Nota &amp; Audit Kas
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Masuk ke Dashboard
            </h1>
            <p className="text-sm text-muted-foreground">
              Gunakan akun Admin Keuangan atau Pemilik Usaha. Staf lapangan
              tidak perlu masuk ke sini — cukup kirim foto nota lewat chat.
            </p>
          </div>

          <Card className="rounded-2xl border-border bg-card shadow-2xs">
            <CardContent className="p-6">
              <LoginForm nextPath={params.next} />
            </CardContent>
          </Card>

          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2
              className="size-3.5 shrink-0 text-success"
              aria-hidden="true"
            />
            <span>
              Setiap keputusan dicatat dalam jejak audit yang tidak bisa diubah.
            </span>
          </p>
        </div>
      </section>

      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-white/5 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-white/5 blur-2xl"
        />

        <div className="relative z-10 flex items-center gap-2.5 text-sm font-medium text-white/90">
          <ShieldCheck className="size-5" aria-hidden="true" />
          <span>Closr untuk Tour Operator &amp; Pengelola Vila</span>
        </div>

        <div className="relative z-10 flex max-w-lg flex-col gap-8">
          <div className="flex flex-col gap-3">
            <h2 className="text-3xl leading-tight font-semibold tracking-tight text-white">
              Semua nota terkumpul rapi, potensi kebocoran kas tertahan sejak
              awal.
            </h2>
            <p className="text-sm leading-relaxed text-white/80">
              Ubah foto nota dari chat menjadi data teraudit lengkap dengan
              rekonsiliasi mutasi bank dan laporan per trip atau vila.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            {WORKFLOW_STEPS.map(({ Icon, title, description }) => (
              <div
                key={title}
                className="flex items-start gap-3.5 rounded-xl border border-white/15 bg-white/8 p-4"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-0.5">
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="text-xs leading-relaxed text-white/80">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-white/70">
          Keputusan tetap di tangan manusia — sistem membantu memeriksa dan
          menjelaskan alasannya.
        </p>
      </aside>
    </main>
  );
}

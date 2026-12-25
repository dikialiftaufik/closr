import { ShieldCheck } from "lucide-react";
import { LoginForm } from "./login-form";

interface LoginPageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-surface p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Closr
            </h1>
            <p className="text-xs text-slate-600">
              Pencatatan Nota &amp; Audit Kas
            </p>
          </div>
        </div>

        <p className="mb-6 text-sm text-slate-600">
          Masuk dengan akun Admin Keuangan atau Pemilik Usaha Anda. Staf lapangan
          cukup mengirim foto nota lewat WhatsApp.
        </p>

        <LoginForm nextPath={params.next} />
      </div>
    </main>
  );
}

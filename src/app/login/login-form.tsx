"use client";

import { useActionState } from "react";
import { AlertCircle, Loader2, LogIn } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { signInAction, type SignInState } from "./actions";

const initialState: SignInState = {
  error: null,
};

interface LoginFormProps {
  nextPath?: string;
}

export function LoginForm({ nextPath }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState,
  );

  return (
    <>
      {isPending && (
        <div
          aria-live="polite"
          aria-label="Menyiapkan dashboard"
          className="fixed inset-0 z-50 flex flex-col bg-background"
        >
          <div className="flex h-14 items-center justify-between border-b border-border bg-card px-6">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-8 w-44 rounded-lg" />
          </div>
          <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-7 w-44" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5"
                >
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="size-8 rounded-lg" />
                  </div>
                  <Skeleton className="h-7 w-20" />
                  <Skeleton className="h-3 w-32" />
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-border bg-card p-5">
              <Skeleton className="mb-4 h-5 w-40" />
              <div className="flex flex-col gap-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-10 w-full rounded-lg" />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <form action={formAction} className="flex flex-col gap-4" noValidate>
      {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

      {state.error ? (
        <Alert
          variant="destructive"
          className="border-danger/30 bg-danger-bg text-danger"
        >
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-danger">
            {state.error}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="nama@perusahaan.com"
          className="h-10"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="password">Kata sandi</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="Masukkan kata sandi"
          className="h-10"
        />
      </div>

      <Button
        type="submit"
        disabled={isPending}
        className="mt-1 h-10 w-full gap-2"
      >
        {isPending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <LogIn className="size-4" aria-hidden="true" />
        )}
        <span>{isPending ? "Memproses…" : "Masuk ke Dashboard"}</span>
      </Button>
    </form>
    </>
  );
}

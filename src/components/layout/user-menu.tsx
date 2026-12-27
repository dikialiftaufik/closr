"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Building2, ChevronDown, LogOut, Settings } from "lucide-react";
import { signOutAction } from "@/app/login/actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { MemberRole } from "@/db/types";

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Pemilik Usaha",
  finance: "Admin Keuangan",
};

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CL";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

interface UserMenuProps {
  organizationName: string;
  userFullName: string;
  userEmail: string;
  userRole: MemberRole;
}

export function UserMenu({
  organizationName,
  userFullName,
  userEmail,
  userRole,
}: UserMenuProps) {
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [isSigningOut, startTransition] = useTransition();

  const initials = getInitials(userFullName);

  function handleConfirmSignOut() {
    startTransition(async () => {
      await signOutAction();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="group h-9 gap-2 rounded-full px-1.5 hover:bg-muted/70 data-[state=open]:bg-muted sm:rounded-lg sm:pr-2.5 sm:pl-1.5"
            aria-label={`Menu akun ${userFullName}`}
          >
            <Avatar className="size-8 rounded-full border border-border">
              <AvatarFallback className="rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="hidden max-w-[156px] text-left leading-tight sm:grid">
              <span className="truncate text-sm font-semibold text-foreground">
                {userFullName}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {ROLE_LABELS[userRole]}
              </span>
            </div>
            <ChevronDown
              className="hidden size-3.5 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180 sm:block"
              aria-hidden="true"
            />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          className="w-64 rounded-xl border-border-strong shadow-overlay"
          side="bottom"
          align="end"
          sideOffset={8}
        >
          <DropdownMenuLabel className="p-2.5 font-normal">
            <div className="flex items-start gap-2.5">
              <Avatar className="mt-0.5 size-9 shrink-0 rounded-full border border-border">
                <AvatarFallback className="rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-sm font-semibold text-foreground">
                  {userFullName}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {userEmail}
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                    {ROLE_LABELS[userRole]}
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-surface-subtle px-2.5 py-1.5 text-xs text-muted-foreground">
              <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{organizationName}</span>
            </div>
          </DropdownMenuLabel>

          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings className="size-4" aria-hidden="true" />
                <span>Pengaturan Organisasi</span>
              </Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setConfirmLogoutOpen(true)}
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>Keluar dari Akun</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmLogoutOpen}
        onOpenChange={setConfirmLogoutOpen}
        title="Keluar dari Closr?"
        description="Sesi dashboard saat ini akan diakhiri. Kamu perlu masuk kembali untuk meninjau nota atau mengelola laporan."
        confirmLabel="Ya, Keluar"
        cancelLabel="Batal"
        variant="destructive"
        isPending={isSigningOut}
        onConfirm={handleConfirmSignOut}
      />
    </>
  );
}

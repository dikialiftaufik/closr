"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Building2,
  ChevronsUpDown,
  LogOut,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { signOutAction } from "@/app/login/actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { MemberRole } from "@/db/types";
import { NAV_GROUPS, type NavKey } from "./nav-config";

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

interface AppSidebarProps {
  organizationName: string;
  userFullName: string;
  userEmail: string;
  userRole: MemberRole;
  activeNav: NavKey;
  pendingReviewCount?: number;
}

export function AppSidebar({
  organizationName,
  userFullName,
  userEmail,
  userRole,
  activeNav,
  pendingReviewCount,
}: AppSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar();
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
      <Sidebar collapsible="icon" variant="sidebar">
        <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                asChild
                tooltip={`Closr — ${organizationName}`}
                className="hover:bg-sidebar-accent/70"
              >
                <Link
                  href="/"
                  onClick={() => isMobile && setOpenMobile(false)}
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-2xs">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  </div>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                      Closr
                    </span>
                    <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <Building2 className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{organizationName}</span>
                    </span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent className="px-2 py-2">
          {NAV_GROUPS.map((group) => (
            <SidebarGroup key={group.id} className="py-1.5">
              <SidebarGroupLabel className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map(({ key, href, label, Icon }) => {
                    const isActive = activeNav === key;
                    const hasReviewBadge =
                      key === "review" &&
                      typeof pendingReviewCount === "number" &&
                      pendingReviewCount > 0;
                    return (
                      <SidebarMenuItem key={key}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={label}
                          className={`h-9 rounded-lg font-medium transition-colors data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground ${hasReviewBadge ? "pr-9" : ""}`}
                        >
                          <Link
                            href={href}
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => isMobile && setOpenMobile(false)}
                          >
                            <Icon className="size-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">{label}</span>
                            {hasReviewBadge && (
                              <span className="sr-only">
                                {`, ${pendingReviewCount} nota perlu ditinjau`}
                              </span>
                            )}
                          </Link>
                        </SidebarMenuButton>
                        {hasReviewBadge && (
                          <SidebarMenuBadge
                            aria-hidden="true"
                            className="right-2 h-5 min-w-5 -translate-y-1/2 rounded-full bg-danger px-1.5 text-[11px] leading-none font-semibold tabular-nums text-destructive-foreground peer-hover/menu-button:text-destructive-foreground peer-data-[active=true]/menu-button:text-destructive-foreground peer-data-[size=default]/menu-button:top-1/2"
                          >
                            {pendingReviewCount > 99 ? "99+" : pendingReviewCount}
                          </SidebarMenuBadge>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter className="border-t border-sidebar-border p-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    className="h-12 rounded-lg data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                    aria-label="Menu akun pengguna"
                  >
                    <Avatar className="size-8 rounded-lg border border-border">
                      <AvatarFallback className="rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left leading-tight">
                      <span className="truncate text-sm font-medium text-foreground">
                        {userFullName}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {ROLE_LABELS[userRole]}
                      </span>
                    </div>
                    <ChevronsUpDown
                      className="ml-auto size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-60 rounded-xl"
                  side={isMobile ? "top" : "right"}
                  align="end"
                  sideOffset={8}
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex items-center gap-2.5 py-1">
                      <Avatar className="size-9 rounded-lg border border-border">
                        <AvatarFallback className="rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="grid flex-1 text-left leading-tight">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {userFullName}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {userEmail}
                        </span>
                        <span className="mt-0.5 truncate text-[11px] font-medium text-primary">
                          {ROLE_LABELS[userRole]}
                        </span>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem asChild>
                      <Link
                        href="/settings"
                        onClick={() => isMobile && setOpenMobile(false)}
                      >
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
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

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

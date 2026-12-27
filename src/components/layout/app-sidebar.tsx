"use client";

import Image from "next/image";
import Link from "next/link";
import {
  Sidebar,
  SidebarContent,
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
import { NAV_GROUPS, type NavKey } from "./nav-config";

interface AppSidebarProps {
  activeNav: NavKey;
  pendingReviewCount?: number;
}

export function AppSidebar({
  activeNav,
  pendingReviewCount,
}: AppSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon" variant="sidebar">
        <SidebarHeader className="flex h-14 items-center justify-center border-b border-sidebar-border p-2">
          <SidebarMenu>
            <SidebarMenuItem className="flex justify-center">
              <SidebarMenuButton
                size="lg"
                asChild
                tooltip="Closr"
                className="h-10 items-center justify-center rounded-lg px-2 hover:bg-sidebar-accent/70 group-data-[collapsible=icon]:p-0!"
              >
                <Link
                  href="/"
                  aria-label="Closr - Beranda"
                  onClick={() => isMobile && setOpenMobile(false)}
                >
                  <Image
                    src="/logo-primary-closr.webp"
                    alt="Closr"
                    width={105}
                    height={28}
                    priority
                    className="h-7 w-auto select-none object-contain group-data-[collapsible=icon]:hidden"
                  />
                  <Image
                    src="/logo-submark-closr.webp"
                    alt="Closr"
                    width={28}
                    height={28}
                    priority
                    className="hidden size-7 shrink-0 select-none object-contain group-data-[collapsible=icon]:block"
                  />
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent className="px-2 py-2">
          {NAV_GROUPS.map((group) => (
            <SidebarGroup key={group.id} className="py-1.5">
              <SidebarGroupLabel className="px-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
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
                            className="right-2 h-5 min-w-5 -translate-y-1/2 rounded-full bg-danger px-1.5 text-xs leading-none font-semibold tabular-nums text-destructive-foreground peer-hover/menu-button:text-destructive-foreground peer-data-[active=true]/menu-button:text-destructive-foreground peer-data-[size=default]/menu-button:top-1/2"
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

        <SidebarRail />
      </Sidebar>
  );
}

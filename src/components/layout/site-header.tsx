"use client";

import Link from "next/link";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { MemberRole } from "@/db/types";
import { CommandPalette } from "./command-palette";
import { NAV_BY_KEY, type NavKey } from "./nav-config";
import { UserMenu } from "./user-menu";

export interface BreadcrumbTrailItem {
  label: string;
  href?: string;
}

interface SiteHeaderProps {
  activeNav: NavKey;
  breadcrumbs?: BreadcrumbTrailItem[];
  organizationName: string;
  userFullName: string;
  userEmail: string;
  userRole: MemberRole;
}

export function SiteHeader({
  activeNav,
  breadcrumbs,
  organizationName,
  userFullName,
  userEmail,
  userRole,
}: SiteHeaderProps) {
  const currentNav = NAV_BY_KEY[activeNav];
  const trail: BreadcrumbTrailItem[] =
    breadcrumbs && breadcrumbs.length > 0
      ? breadcrumbs
      : [{ label: currentNav.label }];

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger className="-ml-1 size-8" aria-label="Buka atau tutup sidebar" />
        <Separator orientation="vertical" className="mr-1 h-4" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            {activeNav !== "home" && (
              <>
                <BreadcrumbItem className="hidden md:inline-flex">
                  <BreadcrumbLink asChild>
                    <Link href="/">Ringkasan</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden md:inline-flex" />
              </>
            )}
            {trail.map((item, idx) => {
              const isLast = idx === trail.length - 1;
              return (
                <Fragment key={`${item.label}-${idx}`}>
                  <BreadcrumbItem className="min-w-0">
                    {isLast || !item.href ? (
                      <BreadcrumbPage className="truncate font-medium text-foreground">
                        {item.label}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild>
                        <Link href={item.href} className="truncate">
                          {item.label}
                        </Link>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                  {!isLast && <BreadcrumbSeparator />}
                </Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <CommandPalette />
        <Separator orientation="vertical" className="hidden h-5 sm:block" />
        <UserMenu
          organizationName={organizationName}
          userFullName={userFullName}
          userEmail={userEmail}
          userRole={userRole}
        />
      </div>
    </header>
  );
}

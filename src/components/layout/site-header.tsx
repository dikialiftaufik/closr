"use client";

import Link from "next/link";
import { Fragment } from "react";
import { ClipboardCheck } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { CommandPalette } from "./command-palette";
import { NAV_BY_KEY, type NavKey } from "./nav-config";

export interface BreadcrumbTrailItem {
  label: string;
  href?: string;
}

interface SiteHeaderProps {
  activeNav: NavKey;
  pendingReviewCount?: number;
  breadcrumbs?: BreadcrumbTrailItem[];
}

export function SiteHeader({
  activeNav,
  pendingReviewCount,
  breadcrumbs,
}: SiteHeaderProps) {
  const currentNav = NAV_BY_KEY[activeNav];
  const trail: BreadcrumbTrailItem[] =
    breadcrumbs && breadcrumbs.length > 0
      ? breadcrumbs
      : [{ label: currentNav.label }];

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/90 px-4 backdrop-blur-sm sm:px-6">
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

      <div className="flex shrink-0 items-center gap-2">
        <CommandPalette />
        {activeNav !== "review" &&
          typeof pendingReviewCount === "number" &&
          pendingReviewCount > 0 && (
            <Button
              asChild
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 rounded-lg border-danger/30 bg-danger-bg/70 px-2.5 text-xs font-medium text-danger hover:bg-danger-bg hover:text-danger"
            >
              <Link href="/review">
                <ClipboardCheck className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Antrean</span>
                <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold tabular-nums text-white">
                  {pendingReviewCount}
                </span>
              </Link>
            </Button>
          )}
      </div>
    </header>
  );
}

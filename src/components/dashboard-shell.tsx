import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import type { AuthenticatedContext } from "@/db/auth";
import { AppSidebar } from "./layout/app-sidebar";
import type { NavKey } from "./layout/nav-config";
import { NavigationProgress } from "./layout/navigation-progress";
import { SiteHeader, type BreadcrumbTrailItem } from "./layout/site-header";
import { RealtimeReceiptsListener } from "./realtime-receipts-listener";

interface DashboardShellProps {
  auth: AuthenticatedContext;
  activeNav: NavKey;
  pendingReviewCount?: number;
  breadcrumbs?: BreadcrumbTrailItem[];
  children: React.ReactNode;
}

export function DashboardShell({
  auth,
  activeNav,
  pendingReviewCount,
  breadcrumbs,
  children,
}: DashboardShellProps) {
  return (
    <SidebarProvider>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-overlay"
      >
        Lewati ke konten utama
      </a>
      <NavigationProgress />
      <RealtimeReceiptsListener orgId={auth.organization.id} />
      <AppSidebar
        activeNav={activeNav}
        pendingReviewCount={pendingReviewCount}
      />
      <SidebarInset className="min-w-0 bg-background">
        <SiteHeader
          activeNav={activeNav}
          breadcrumbs={breadcrumbs}
          organizationName={auth.organization.name}
          userFullName={auth.member.full_name}
          userEmail={auth.email}
          userRole={auth.member.role}
        />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-5 outline-none sm:px-6 sm:py-6 lg:px-8"
        >
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

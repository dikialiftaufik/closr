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
      <NavigationProgress />
      <RealtimeReceiptsListener orgId={auth.organization.id} />
      <AppSidebar
        organizationName={auth.organization.name}
        userFullName={auth.member.full_name}
        userEmail={auth.email}
        userRole={auth.member.role}
        activeNav={activeNav}
        pendingReviewCount={pendingReviewCount}
      />
      <SidebarInset className="min-w-0 bg-background">
        <SiteHeader
          activeNav={activeNav}
          pendingReviewCount={pendingReviewCount}
          breadcrumbs={breadcrumbs}
        />
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-6 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

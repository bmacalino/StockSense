"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlertIcon } from "lucide-react";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ADMIN_NAV, AppSidebar, NAV, isAdminPath } from "@/components/app-sidebar";
import { ItemSheetProvider } from "@/components/item-sheet";
import { LoadError } from "@/components/page";
import { ApiError } from "@/lib/api";
import { useMe } from "@/lib/queries";

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const signedOut = me.error instanceof ApiError && me.error.status === 401;

  useEffect(() => {
    if (signedOut) router.replace(`/login${pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : ""}`);
  }, [signedOut, router, pathname]);

  if (signedOut)
    return (
      <div className="flex min-h-svh">
        <div className="hidden w-64 border-r p-4 md:block">
          <Skeleton className="h-8 w-32" />
        </div>
        <div className="flex-1 p-8">
          <Skeleton className="h-9 w-64" />
        </div>
      </div>
    );
  // While the user loads, render the page anyway (it fetches its own data; the API checks the session),
  // so navigation shows content straight away instead of a blank shell.
  if (me.isPending)
    return (
      <div className="flex min-h-svh">
        <div className="hidden w-64 shrink-0 border-r bg-sidebar p-4 md:block">
          <Skeleton className="h-8 w-32" />
        </div>
        <ItemSheetProvider>
          <div className="mx-auto w-full max-w-[1280px] min-w-0 px-4 py-6 md:px-8 md:py-8">{children}</div>
        </ItemSheetProvider>
      </div>
    );
  if (!me.data)
    return (
      <div className="p-8">
        <LoadError error={me.error} />
      </div>
    );

  const user = me.data;
  const title = [...NAV, ...ADMIN_NAV].find((n) => (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)))?.label ?? "";
  const blocked = user.role !== "admin" && isAdminPath(pathname);
  return (
    <SidebarProvider>
      <AppSidebar user={user} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-vertical:h-4" />
          <span className="text-sm font-medium">{title}</span>
        </header>
        <ItemSheetProvider>
          {/* SidebarInset is already the page's <main> */}
          <div className="mx-auto w-full max-w-[1280px] min-w-0 px-4 py-6 md:px-8 md:py-8">
            {blocked ? (
              <Empty className="py-20">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ShieldAlertIcon />
                  </EmptyMedia>
                  <EmptyTitle>Admins only</EmptyTitle>
                  <EmptyDescription>Ask an admin if you need something on this page.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              children
            )}
          </div>
        </ItemSheetProvider>
      </SidebarInset>
    </SidebarProvider>
  );
}

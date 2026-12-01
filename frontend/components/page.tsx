"use client";

import type { ReactNode } from "react";
import { DatabaseIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { TextureCard } from "@/components/ui/texture-card";
import { buttonVariants } from "@/components/ui/button";
import { RollingNumber } from "@/components/ui/rolling-number";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { errorText } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/queries";

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-[72ch] text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, description, action, children, className }: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card p-5 text-card-foreground", className)}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold tracking-tight">{title}</h2>}
            {description && <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Cult UI texture card with an animated number. */
export function StatCard({ label, value, format, hint, accent, className }: {
  label: ReactNode;
  value: number | null | undefined;
  format?: (n: number) => string;
  hint?: ReactNode;
  accent?: string;
  className?: string;
}) {
  return (
    <TextureCard className={cn("min-w-0", className)}>
      <div className="px-5 pt-4 pb-4">
        <div className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
          {accent && <span className={cn("size-2 rounded-full", accent)} />}
          {label}
        </div>
        <div className="mt-1.5 text-[28px] leading-tight font-semibold text-foreground">
          {value == null ? "—" : <RollingNumber value={value} format={format ?? ((n) => Math.round(n).toLocaleString("en-PH"))} />}
        </div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </div>
    </TextureCard>
  );
}

export function Metric({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card p-4">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** Shown when there is no data yet. Admins get a link to the Data page. */
export function NoData({ what = "Nothing to show yet" }: { what?: string }) {
  const me = useMe();
  const admin = me.data?.role === "admin";
  return (
    <TextureCard>
      <Empty className="py-14">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <DatabaseIcon />
          </EmptyMedia>
          <EmptyTitle>{what}</EmptyTitle>
          <EmptyDescription>
            {admin
              ? "Import your sales history as a CSV, or load the sample store to try StockSense out."
              : "An admin needs to import the store’s sales history first."}
          </EmptyDescription>
        </EmptyHeader>
        {admin && (
          <EmptyContent>
            <Link href="/data" className={buttonVariants()}>
              Go to Data
            </Link>
          </EmptyContent>
        )}
      </Empty>
    </TextureCard>
  );
}

export function LoadError({ error }: { error: unknown }) {
  return (
    <Alert variant="destructive">
      <TriangleAlertIcon />
      <AlertTitle>Couldn’t load this page</AlertTitle>
      <AlertDescription>{errorText(error)}</AlertDescription>
    </Alert>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-9 w-64" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

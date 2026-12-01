import { cn } from "@/lib/utils";
import { CLASSES } from "@/lib/format";
import type { Cat } from "@/lib/types";

const CAT_STYLE = [
  "text-fast bg-fast/12 dark:bg-fast/15",
  "text-slow bg-slow/14 dark:bg-slow/15",
  "text-obs bg-obs/12 dark:bg-obs/15",
] as const;
const CAT_DOT = ["bg-fast", "bg-slow", "bg-obs"] as const;

export function CategoryBadge({ k, className }: { k: Cat | null | undefined; className?: string }) {
  if (k == null)
    return (
      <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium text-muted-foreground ring-1 ring-border", className)}>
        Not classified
      </span>
    );
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs font-semibold whitespace-nowrap", CAT_STYLE[k], className)}>
      <span className={cn("size-1.5 rounded-full", CAT_DOT[k])} />
      {CLASSES[k]}
    </span>
  );
}

export const catText = ["text-fast", "text-slow", "text-obs"] as const;
export const catBg = CAT_DOT;

/** A thin bar with the share filled, used for confidence and vote shares. */
export function Meter({ value, className, barClass = "bg-foreground" }: { value: number; className?: string; barClass?: string }) {
  return (
    <span className={cn("inline-block h-1.5 w-12 overflow-hidden rounded-full bg-muted align-middle", className)}>
      <span className={cn("block h-full rounded-full", barClass)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </span>
  );
}

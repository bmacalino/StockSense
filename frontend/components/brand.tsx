import { cn } from "@/lib/utils";

/** Three bars, tall to short: fast, slow, obsolete. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-6 grid-cols-3 items-end gap-0.5", className)}>
      <i className="block h-full rounded-[2px] bg-fast" />
      <i className="block h-3/5 rounded-[2px] bg-slow" />
      <i className="block h-[28%] rounded-[2px] bg-obs" />
    </span>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="text-[17px] font-semibold tracking-tight">StockSense</span>
    </span>
  );
}

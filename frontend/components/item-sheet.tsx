"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"; // XAxis is hidden; it keys the bars
import { PencilIcon } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { CategoryBadge } from "@/components/pills";
import { ItemDialog } from "@/components/item-dialog";
import { useItemDetail, useMe } from "@/lib/queries";
import { CLASSES, day, fmt, pct, peso } from "@/lib/format";
import { cn } from "@/lib/utils";

const Ctx = createContext<(id: number) => void>(() => {});
export const useOpenItem = () => useContext(Ctx);

export function ItemSheetProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const openItem = useCallback((i: number) => {
    setId(i);
    setOpen(true);
  }, []);
  return (
    <Ctx.Provider value={openItem}>
      {children}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">{id != null && <ItemBody id={id} />}</SheetContent>
      </Sheet>
    </Ctx.Provider>
  );
}

const BAR_VAR = ["var(--fast)", "var(--slow)", "var(--obs)"];
const IND = ["[&_[data-slot=progress-indicator]]:bg-fast", "[&_[data-slot=progress-indicator]]:bg-slow", "[&_[data-slot=progress-indicator]]:bg-obs"];

function ItemBody({ id }: { id: number }) {
  const q = useItemDetail(id);
  const me = useMe();
  const [editing, setEditing] = useState(false);
  const d = q.data;
  const a = d?.analysis;
  const chart = useMemo(() => {
    const w = d?.win ?? [];
    return Array.from({ length: 18 }, (_, i) => ({ units: w[17 - i] ?? 0, i }));
  }, [d?.win]);
  const cfg: ChartConfig = { units: { label: "Units", color: a?.pred != null ? BAR_VAR[a.pred] : "var(--brand)" } };
  if (q.isPending)
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  if (!d) return <div className="p-6 text-sm text-muted-foreground">Couldn’t load this item.</div>;
  const it = d.item;
  const ahead = d.mode === "ahead";
  return (
    <>
      <SheetHeader className="pr-12">
        <SheetTitle className="text-lg">{it.name}</SheetTitle>
        <SheetDescription>
          {it.sku}
          {it.category && ` · ${it.category}`}
          {!it.active && " · turned off"}
        </SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-4 pb-8">
        {me.data?.role === "admin" && (
          <>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilIcon /> Edit item
            </Button>
            <ItemDialog open={editing} onOpenChange={setEditing} item={it} />
          </>
        )}
        {a ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {ahead && <span className="text-muted-foreground">In {d.horizon} days</span>}
              <CategoryBadge k={a.pred} />
              {a.conf != null && (
                <span className="text-muted-foreground">
                  {pct(a.conf, 0)} of {a.basis === "oob" ? "the trees that never saw it" : "trees"} agree
                </span>
              )}
              {a.label != null && (
                <span className={cn("text-xs", a.label === a.pred ? "text-muted-foreground" : "font-semibold text-obs")}>
                  {ahead ? "Today" : "Label"}: {CLASSES[a.label]}
                  {!ahead && a.split === "test" ? " (test item)" : !ahead && a.split === "train" ? " (training item)" : ""}
                </span>
              )}
            </div>
            {a.proba && (
              <div className="space-y-2.5">
                {a.proba.map((p, k) => (
                  <Progress key={k} value={Math.round(p * 100)} className={cn("gap-1.5", IND[k])}>
                    <ProgressLabel className="text-[13px] font-normal">{CLASSES[k]}</ProgressLabel>
                    <ProgressValue className="text-[13px]">{() => pct(p, 0)}</ProgressValue>
                  </Progress>
                ))}
              </div>
            )}
            <div>
              <h3 className="mb-2 text-sm font-semibold">Units sold per 30 days</h3>
              <ChartContainer config={cfg} className="aspect-auto h-36 w-full">
                <BarChart data={chart} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="i" hide />
                  <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
                  <Bar dataKey="units" fill="var(--color-units)" radius={3} />
                </BarChart>
              </ChartContainer>
              <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                <span>18 months ago</span>
                <span>Latest 30 days</span>
              </div>
            </div>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">In stock</dt>
              <dd>
                {it.stock_on_hand == null ? "Not counted" : fmt(it.stock_on_hand)}
                {a.value != null && <span className="text-muted-foreground"> · worth {peso(a.value)}</span>}
              </dd>
              <dt className="text-muted-foreground">Unit cost</dt>
              <dd>{it.unit_cost == null ? "—" : peso(it.unit_cost)}</dd>
              <dt className="text-muted-foreground">Last sold</dt>
              <dd>{a.dsl === 0 ? "On the latest data day" : `${fmt(a.dsl)} days before the latest data day`}</dd>
              <dt className="text-muted-foreground">Units sold</dt>
              <dd>{fmt(a.q30)} in 30 days · {fmt(a.q90)} in 90 · {fmt(a.q365)} in 365</dd>
            </dl>
            {d.features && d.features.length > 0 && (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Features the model used</h3>
                <p className="mb-2 text-xs text-muted-foreground">As of {day(d.ref_day)}, the latest day with a sale.</p>
                <Table>
                  <TableBody>
                    {d.features.map((f) => (
                      <TableRow key={f.key} className="hover:bg-transparent">
                        <TableCell className="py-1.5 text-muted-foreground">{f.label}</TableCell>
                        <TableCell className="py-1.5 text-right tabular-nums">
                          {f.value == null ? "—" : f.key === "cover" && f.value >= 999 ? "999+" : fmt(f.value, ["trend", "cv", "turn"].includes(f.key) ? 2 : 0)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This item is turned off, so it isn’t analysed.</p>
        )}
      </div>
    </>
  );
}

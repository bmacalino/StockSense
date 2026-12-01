"use client";

import { useMemo, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { DownloadIcon } from "lucide-react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { buttonVariants } from "@/components/ui/button";
import { LoadError, NoData, PageHeader, PageSkeleton, Panel, StatCard } from "@/components/page";
import { CategoryBadge, catBg, catText } from "@/components/pills";
import { useOpenItem } from "@/components/item-sheet";
import { useDashboard } from "@/lib/queries";
import { CAT_KEYS, CLASSES, day, fmt, pct, peso } from "@/lib/format";
import type { Dashboard } from "@/lib/types";

const MEANING = [
  "Sells steadily. Replenish on schedule so it never runs out.",
  "Sells occasionally. Order smaller amounts and watch the trend.",
  "Has stopped selling. Clear, bundle or write off what’s left.",
];

export default function OverviewPage() {
  const q = useDashboard();
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <LoadError error={q.error} />;
  const d = q.data;
  if (d.empty || !d.categories) {
    return (
      <>
        <PageHeader title="Inventory overview" description="Every item’s predicted movement and where money is tied up." />
        <NoData what="No inventory data yet" />
      </>
    );
  }
  const r = d.run;
  const sub = r
    ? `${fmt(d.info.items)} items, ${r.mode === "ahead" ? `each predicted ${r.horizon} days ahead` : "classified"} from sales up to ${day(d.info.last_date)}. Test accuracy ${pct(r.acc)} with a ${r.trees}-tree random forest (run #${r.id}).`
    : `${fmt(d.info.items)} items. No model has been trained yet.`;
  return (
    <>
      <PageHeader title="Inventory overview" description={sub}
        actions={<a href="/api/export/classifications.csv" className={buttonVariants({ variant: "outline" })}><DownloadIcon /> Export classifications</a>} />
      {d.unclassified ? (
        <p className="-mt-3 mb-5 text-sm text-muted-foreground">
          {fmt(d.unclassified)} item{d.unclassified === 1 ? " was" : "s were"} added after the last training run and aren’t classified yet. Retrain on the Model page to include {d.unclassified === 1 ? "it" : "them"}.
        </p>
      ) : null}
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          {d.categories.map((c) => (
            <StatCard key={c.k} label={CLASSES[c.k]} accent={catBg[c.k]} value={c.count}
              hint={`${pct(c.share, 0)} of items${c.value != null ? ` · ${peso(c.value)} in stock` : ""}`} />
          ))}
        </div>

        <Panel title="Every item, one line each" description="Sorted by predicted category. Solid lines are confident predictions; faint lines are borderline. Hover to see an item, click to open it.">
          <Strip d={d} />
        </Panel>

        <div className="grid gap-4 lg:grid-cols-3">
          {d.categories.map((c) => (
            <div key={c.k} className="rounded-xl border bg-card p-5">
              <CategoryBadge k={c.k} />
              <p className="mt-3 text-[13px] text-muted-foreground">{MEANING[c.k]}</p>
              <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[13px]">
                <dt className="text-muted-foreground">Median days since last sale</dt>
                <dd className="text-right font-medium">{fmt(c.median_dsl)}</dd>
                <dt className="text-muted-foreground">Units sold, last 90 days</dt>
                <dd className="text-right font-medium">{fmt(c.units_90)}</dd>
              </dl>
            </div>
          ))}
        </div>

        <Panel title="Capital tied up" description="Slow-moving and obsolete items holding the most stock value. Candidates for markdowns, bundles or write-offs.">
          {d.info.has_stock && d.info.has_cost ? (
            <TiedList rows={d.tied ?? []} />
          ) : (
            <p className="py-3 text-sm text-muted-foreground">Needs stock on hand and unit costs in your data.</p>
          )}
        </Panel>

        <Panel title="Units sold per month, by predicted category">
          <Monthly d={d} />
        </Panel>
      </div>
    </>
  );
}

function TiedList({ rows }: { rows: NonNullable<Dashboard["tied"]> }) {
  const open = useOpenItem();
  if (!rows.length) return <p className="py-3 text-sm text-muted-foreground">No slow-moving or obsolete stock.</p>;
  return (
    <ul className="divide-y">
      {rows.map((x) => (
        <li key={x.id}>
          <button type="button" onClick={() => open(x.id)} className="group grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2.5 text-left">
            <span className="truncate font-medium group-hover:text-primary">{x.name}</span>
            <span className="row-span-2 self-center text-right font-semibold tabular-nums">{peso(x.value)}</span>
            <span className="truncate text-xs text-muted-foreground">{CLASSES[x.pred]}, last sold {fmt(x.dsl)} days ago</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Strip({ d }: { d: Dashboard }) {
  const open = useOpenItem();
  const ref = useRef<SVGSVGElement>(null);
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null);
  const strip = d.strip ?? [];
  const n = strip.length;
  const counts = [0, 1, 2].map((k) => strip.filter((s) => s.pred === k).length);
  const at = (clientX: number) => {
    const b = ref.current!.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor(((clientX - b.left) / b.width) * n)));
    return { s: strip[i], x: Math.max(70, Math.min(b.width - 70, clientX - b.left)) };
  };
  const gap = n < 400 ? 0.18 : 0;
  return (
    <div>
      <div className="relative">
        <svg ref={ref} viewBox={`0 0 ${Math.max(n, 1)} 1`} preserveAspectRatio="none" className="block h-28 w-full cursor-crosshair rounded-md"
          role="img" aria-label="Items by predicted category"
          onMouseMove={(e) => { const { s, x } = at(e.clientX); if (s) setTip({ x, text: `${s.name} · ${CLASSES[s.pred]} · ${pct(s.conf, 0)}` }); }}
          onMouseLeave={() => setTip(null)}
          onClick={(e) => { const { s } = at(e.clientX); if (s) open(s.id); }}>
          {strip.map((s, i) => (
            <rect key={s.id} x={i + gap / 2} y={0} width={1 - gap} height={1} fill={`var(--${CAT_KEYS[s.pred]})`}
              opacity={(0.25 + 0.75 * Math.max(0, (s.conf - 0.34) / 0.66)).toFixed(2)} shapeRendering="crispEdges" />
          ))}
        </svg>
        {tip && (
          <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-md bg-foreground px-2.5 py-1.5 text-xs whitespace-nowrap text-background"
            style={{ left: tip.x }}>{tip.text}</div>
        )}
      </div>
      <div className="mt-3 flex text-[13px]">
        {counts.map((c, k) => c ? (
          <div key={k} className="min-w-0 truncate pr-2" style={{ flex: `${c} 1 0` }}>
            <b className={`block text-xl font-semibold ${catText[k]}`}>{fmt(c)}</b>
            <span className="text-muted-foreground">{CLASSES[k]}</span>
          </div>
        ) : null)}
      </div>
    </div>
  );
}

const MONTH_CFG: ChartConfig = {
  fast: { label: "Fast-moving", color: "var(--fast)" },
  slow: { label: "Slow-moving", color: "var(--slow)" },
  obs: { label: "Obsolete", color: "var(--obs)" },
};

function Monthly({ d }: { d: Dashboard }) {
  const data = useMemo(() => (d.monthly ?? []).map((m) => {
    const [y, mo] = m.key.split("-").map(Number);
    return { m: new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" }), fast: m.units[0], slow: m.units[1], obs: m.units[2] };
  }), [d.monthly]);
  return (
    <>
      <ChartContainer config={MONTH_CFG} className="aspect-auto h-64 w-full">
        <BarChart data={data} margin={{ left: 4, right: 4, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="m" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis tickLine={false} axisLine={false} width={44} fontSize={12} tickFormatter={(v) => fmt(v)} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="fast" stackId="a" fill="var(--color-fast)" />
          <Bar dataKey="slow" stackId="a" fill="var(--color-slow)" />
          <Bar dataKey="obs" stackId="a" fill="var(--color-obs)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ChartContainer>
      <div className="mt-2 flex flex-wrap justify-center gap-4 text-xs text-muted-foreground">
        {CLASSES.map((c, k) => (
          <span key={c} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-[2px] ${catBg[k]}`} />{c}</span>
        ))}
      </div>
    </>
  );
}

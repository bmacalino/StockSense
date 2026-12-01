"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DownloadIcon, PlusIcon, SearchIcon } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/data-table";
import { LoadError, NoData, PageHeader, PageSkeleton, Panel } from "@/components/page";
import { CategoryBadge, Meter } from "@/components/pills";
import { ItemDialog } from "@/components/item-dialog";
import { useOpenItem } from "@/components/item-sheet";
import { useItemsAnalysis, useMe } from "@/lib/queries";
import { CLASSES, day, fmt, pct } from "@/lib/format";
import type { Row } from "@/lib/types";

export default function ItemsPage() {
  const q = useItemsAnalysis();
  const me = useMe();
  const open = useOpenItem();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [adding, setAdding] = useState(false);
  const d = q.data;
  const ahead = d?.run?.mode === "ahead";
  const hasStock = !!d?.info.has_stock;

  const columns = useMemo<ColumnDef<Row, unknown>[]>(() => {
    const cols: ColumnDef<Row, unknown>[] = [
      {
        id: "name", header: "Item", accessorFn: (r) => r.name.toLowerCase(),
        cell: ({ row: { original: r } }) => (
          <div className="max-w-72 min-w-40">
            <div className="truncate font-medium">{r.name}</div>
            <div className="text-xs text-muted-foreground">{r.sku}</div>
          </div>
        ),
      },
      { id: "cat", header: "Category", accessorFn: (r) => r.category.toLowerCase(), cell: ({ row }) => row.original.category || "—" },
      { id: "pred", header: ahead ? `In ${d?.run?.horizon} days` : "Predicted", accessorFn: (r) => r.pred ?? 9, cell: ({ row }) => <CategoryBadge k={row.original.pred} /> },
      {
        id: "conf", header: "Confidence", accessorFn: (r) => r.conf ?? -1, meta: { numeric: true }, sortDescFirst: true,
        cell: ({ row: { original: r } }) => r.conf == null ? "—" : <span className="inline-flex items-center gap-2"><Meter value={r.conf} />{pct(r.conf, 0)}</span>,
      },
      {
        id: "label", header: ahead ? "Today" : "Label", accessorFn: (r) => r.label ?? 9,
        cell: ({ row: { original: r } }) => r.label == null ? "—" : (
          <span className={r.label !== r.pred ? "font-semibold text-obs" : undefined}>
            {CLASSES[r.label]}
            {!ahead && r.split === "test" && <span className="ml-1 text-xs font-normal text-muted-foreground">test</span>}
          </span>
        ),
      },
      { id: "dsl", header: "Days since sale", accessorFn: (r) => r.dsl, meta: { numeric: true }, sortDescFirst: true, cell: ({ row }) => fmt(row.original.dsl) },
      { id: "q90", header: "Units, 90 days", accessorFn: (r) => r.q90, meta: { numeric: true }, sortDescFirst: true, cell: ({ row }) => fmt(row.original.q90) },
    ];
    if (hasStock)
      cols.push(
        { id: "stock", header: "In stock", accessorFn: (r) => r.stock ?? -1, meta: { numeric: true }, sortDescFirst: true, cell: ({ row }) => fmt(row.original.stock) },
        {
          id: "cover", header: "Days of cover", accessorFn: (r) => r.cover ?? -1, meta: { numeric: true }, sortDescFirst: true,
          cell: ({ row: { original: r } }) => (r.cover == null ? "—" : r.cover >= 999 ? "999+" : fmt(r.cover)),
        },
      );
    return cols;
  }, [ahead, hasStock, d?.run?.horizon]);

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (d?.rows ?? []).filter((r) =>
      (filter === "all" || (filter === "dis" ? r.label != null && r.pred != null && r.label !== r.pred : r.pred === Number(filter))) &&
      (!s || r.name.toLowerCase().includes(s) || r.sku.toLowerCase().includes(s) || r.category.toLowerCase().includes(s)));
  }, [d?.rows, search, filter]);

  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <LoadError error={q.error} />;
  const admin = me.data?.role === "admin";
  const header = (
    <PageHeader title="Items"
      description={ahead
        ? `Expected movement category ${d!.run!.horizon} days after ${day(d!.info.last_date)}, next to the category the labeling rules give each item today.`
        : "Predicted movement category for every item, with the share of trees that agree as confidence. Training items are judged only by the trees that never saw them, so their predictions are as honest as the test items’."}
      actions={<>
        {admin && <Button variant="outline" onClick={() => setAdding(true)}><PlusIcon /> Add item</Button>}
        <a href="/api/export/classifications.csv" className={buttonVariants({ variant: "outline" })}><DownloadIcon /> Export</a>
      </>} />
  );
  if (!d!.rows.length) return <>{header}<NoData what="No items yet" /><ItemDialog open={adding} onOpenChange={setAdding} /></>;
  return (
    <>
      {header}
      <Panel>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <InputGroup className="max-w-sm min-w-52 flex-1">
            <InputGroupAddon><SearchIcon /></InputGroupAddon>
            <InputGroupInput placeholder="Search name, SKU or category" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search items" />
          </InputGroup>
          <ToggleGroup variant="outline" size="sm" value={[filter]} onValueChange={(v) => v.length && setFilter(String(v[0]))} aria-label="Filter by category" className="flex-wrap">
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            <ToggleGroupItem value="0">Fast-moving</ToggleGroupItem>
            <ToggleGroupItem value="1">Slow-moving</ToggleGroupItem>
            <ToggleGroupItem value="2">Obsolete</ToggleGroupItem>
            <ToggleGroupItem value="dis">{ahead ? "Expected to change" : "Differs from label"}</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <DataTable columns={columns} data={rows} onRowClick={(r) => open(r.id)} rowKey={(r) => r.id}
          initialSort={[{ id: "pred", desc: false }]} empty="No items match. Clear the search or pick another filter." />
        <p className="mt-3 text-xs text-muted-foreground">
          {fmt(rows.length)} of {fmt(d!.rows.length)} items.{" "}
          {d!.info.has_label ? "Labels are the validated categories in your data." : ahead ? "“Today” is the labeling rules applied to current sales." : "Labels come from the labeling rules on the Data page."}
        </p>
      </Panel>
      <ItemDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}

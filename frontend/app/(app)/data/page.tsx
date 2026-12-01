"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DownloadIcon, FileSpreadsheetIcon, TriangleAlertIcon, UploadIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader, Panel } from "@/components/page";
import { useCommitImport, useDataInfo, useLoadSample, usePreviewImport, useSettings, useTrain } from "@/lib/queries";
import { errorText } from "@/lib/api";
import { CLASSES, day, fmt, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { DatasetInfo, ImportResult, ImportSummary, Settings } from "@/lib/types";

export default function DataPage() {
  return (
    <>
      <PageHeader title="Data" description="Import the store’s sales history as a CSV. StockSense builds features per item, trains the random forest and classifies every item." />
      <div className="space-y-4">
        <Importer />
        <div className="grid gap-4 lg:grid-cols-2">
          <DatasetPanel />
          <RulesPanel />
        </div>
        <ColumnsPanel />
      </div>
    </>
  );
}

function trainedMessage(r: ImportResult) {
  if (r.trained && r.run) return `Trained run #${r.run.id}: ${pct(r.run.acc)} test accuracy.`;
  if (r.train_error) return `Not trained: ${r.train_error}`;
  return "";
}

function Importer() {
  const router = useRouter();
  const preview = usePreviewImport();
  const commit = useCommitImport();
  const sample = useLoadSample();
  const info = useDataInfo();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sum, setSum] = useState<ImportSummary | null>(null);
  const [mode, setMode] = useState<"replace" | "append">("replace");
  const [train, setTrain] = useState(true);
  const [over, setOver] = useState(false);
  const [confirmSample, setConfirmSample] = useState(false);
  const [err, setErr] = useState("");

  async function pick(f: File | undefined) {
    if (!f) return;
    setErr("");
    setSum(null);
    setFile(f);
    try {
      setSum(await preview.mutateAsync(f));
    } catch (e) {
      setErr(`Couldn’t read ${f.name}. ${errorText(e)}`);
      setFile(null);
    }
  }
  async function doImport() {
    if (!file) return;
    try {
      const r = await commit.mutateAsync({ file, mode, train });
      toast.success(`Imported ${fmt(r.transactions)} transactions for ${fmt(r.items_created + r.items_updated)} items. ${trainedMessage(r)}`, { duration: 8000 });
      setFile(null);
      setSum(null);
      if (r.trained) router.push("/");
    } catch (e) {
      setErr(errorText(e));
    }
  }
  async function doSample() {
    setConfirmSample(false);
    try {
      const r = await sample.mutateAsync();
      toast.success(`Loaded the sample store: ${fmt(r.items_created)} items, ${fmt(r.transactions)} transactions. ${trainedMessage(r)}`, { duration: 8000 });
      router.push("/");
    } catch (e) {
      toast.error(errorText(e));
    }
  }
  const hasData = (info.data?.items ?? 0) > 0;

  return (
    <Panel>
      {!sum ? (
        <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
          className={cn("rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors", over ? "border-primary bg-primary/5" : "border-border")}>
          <FileSpreadsheetIcon className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold">Upload a transaction CSV</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Drop a file here, or choose one. You’ll see what was found before anything is saved.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={() => input.current?.click()} disabled={preview.isPending}>
              {preview.isPending ? <Spinner /> : <UploadIcon />} Choose CSV file
            </Button>
            <Button variant="outline" onClick={() => (hasData ? setConfirmSample(true) : doSample())} disabled={sample.isPending}>
              {sample.isPending && <Spinner />} Load sample store
            </Button>
          </div>
          <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      ) : (
        <Preview sum={sum} file={file!} />
      )}
      {err && (
        <Alert variant="destructive" className="mt-4">
          <TriangleAlertIcon />
          <AlertDescription>{err}</AlertDescription>
        </Alert>
      )}
      {sum && (
        <div className="mt-5 space-y-4 border-t pt-5">
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as "replace" | "append")} className="grid gap-3 sm:grid-cols-2">
            <FieldLabel htmlFor="m-replace">
              <Field orientation="horizontal">
                <RadioGroupItem value="replace" id="m-replace" />
                <FieldContent>
                  <FieldTitle>Replace all data</FieldTitle>
                  <FieldDescription>Removes every item, transaction and model run first. Accounts and settings stay.</FieldDescription>
                </FieldContent>
              </Field>
            </FieldLabel>
            <FieldLabel htmlFor="m-append">
              <Field orientation="horizontal">
                <RadioGroupItem value="append" id="m-append" />
                <FieldContent>
                  <FieldTitle>Add to existing data</FieldTitle>
                  <FieldDescription>Matches items by SKU. Importing the same file twice counts its sales twice.</FieldDescription>
                </FieldContent>
              </Field>
            </FieldLabel>
          </RadioGroup>
          <Field orientation="horizontal">
            <Switch id="train-after" checked={train} onCheckedChange={setTrain} />
            <FieldLabel htmlFor="train-after" className="font-normal">Train a new model after importing</FieldLabel>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button onClick={doImport} disabled={commit.isPending}>{commit.isPending && <Spinner />} {commit.isPending ? "Importing…" : `Import ${fmt(sum.items)} items`}</Button>
            <Button variant="ghost" onClick={() => { setSum(null); setFile(null); setErr(""); }} disabled={commit.isPending}>Cancel</Button>
          </div>
        </div>
      )}
      <AlertDialog open={confirmSample} onOpenChange={setConfirmSample}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace everything with the sample store?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes all {fmt(info.data?.items)} items, {fmt(info.data?.transactions)} transactions and every model run, then loads 152 sample items with 18 months of sales ending yesterday. Accounts and settings stay.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={doSample}>Replace with sample</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

const FIELD_LABEL: Record<string, string> = {
  item_id: "Item ID", item_name: "Name", date: "Date", quantity: "Quantity", category: "Category", unit_cost: "Unit cost",
  stock_on_hand: "Stock on hand", label: "Label", type: "Type",
};

function Preview({ sum, file }: { sum: ImportSummary; file: File }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{file.name}</h2>
        <span className="text-sm text-muted-foreground">{day(sum.first_date)} to {day(sum.last_date)}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat k="Items" v={fmt(sum.items)} />
        <Stat k="Sale rows" v={fmt(sum.sale_rows)} />
        <Stat k="Other rows" v={fmt(sum.other_rows)} h="Read for stock and cost only" />
        <Stat k="Skipped rows" v={fmt(sum.skipped)} warn={sum.skipped > 0} />
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">Columns found</div>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(sum.mapping).map(([k, h]) => (
            <Badge key={k} variant="secondary">{FIELD_LABEL[k] ?? k}{h.toLowerCase() !== k ? ` ← ${h}` : ""}</Badge>
          ))}
        </div>
      </div>
      {(sum.date_note || sum.date_order) && (
        <p className="text-sm text-muted-foreground">Dates read as <b className="text-foreground">{sum.date_order}</b>. {sum.date_note}</p>
      )}
      {!sum.has_label && <p className="text-sm text-muted-foreground">No <code className="rounded bg-muted px-1 text-xs">label</code> column, so the labeling rules below will make the training labels.</p>}
      {sum.errors.length > 0 && (
        <Alert className="border-slow/40 bg-slow/8">
          <TriangleAlertIcon className="text-slow" />
          <AlertTitle>{fmt(sum.skipped)} row{sum.skipped === 1 ? "" : "s"} will be skipped</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 list-disc pl-4 text-foreground">
              {sum.errors.slice(0, 6).map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}
            </ul>
            {sum.errors.length > 6 && <p className="mt-1">…and {fmt(sum.skipped - 6)} more.</p>}
          </AlertDescription>
        </Alert>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Item</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Sale days</TableHead>
              <TableHead className="text-right">Units</TableHead>
              {sum.has_stock && <TableHead className="text-right">Stock</TableHead>}
              {sum.has_cost && <TableHead className="text-right">Cost</TableHead>}
              {sum.has_label && <TableHead>Label</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sum.preview.map((p) => (
              <TableRow key={p.sku} className="hover:bg-transparent">
                <TableCell><div className="max-w-60 truncate font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{p.sku}</div></TableCell>
                <TableCell>{p.category || "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(p.sale_days)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(p.units)}</TableCell>
                {sum.has_stock && <TableCell className="text-right tabular-nums">{fmt(p.stock)}</TableCell>}
                {sum.has_cost && <TableCell className="text-right tabular-nums">{fmt(p.cost, 2)}</TableCell>}
                {sum.has_label && <TableCell>{p.label == null ? "—" : CLASSES[p.label]}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">First {sum.preview.length} of {fmt(sum.items)} items.</p>
    </div>
  );
}

function Stat({ k, v, h, warn }: { k: string; v: string; h?: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border px-3 py-2.5">
      <div className="text-xs text-muted-foreground">{k}</div>
      <div className={cn("text-lg font-semibold", warn && "text-slow")}>{v}</div>
      {h && <div className="text-[11px] text-muted-foreground">{h}</div>}
    </div>
  );
}

function DatasetPanel() {
  const q = useDataInfo();
  const d = q.data;
  const yes = (b?: boolean) => (b ? "Included" : "Not included");
  return (
    <Panel title="Current dataset">
      {!d ? (
        <p className="text-sm text-muted-foreground">{q.isError ? errorText(q.error) : "Loading…"}</p>
      ) : (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-5 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Items</dt><dd>{fmt(d.items)}</dd>
          <dt className="text-muted-foreground">Sales records</dt><dd>{fmt(d.transactions)} <span className="text-muted-foreground">(one per item per day with sales)</span></dd>
          <dt className="text-muted-foreground">Sales from</dt><dd>{d.first_date ? `${day(d.first_date)} to ${day(d.last_date)} (${fmt(d.history_days)} days)` : "No sales yet"}</dd>
          <dt className="text-muted-foreground">Stock on hand</dt><dd>{yes(d.has_stock)}</dd>
          <dt className="text-muted-foreground">Unit cost</dt><dd>{yes(d.has_cost)}</dd>
          <dt className="text-muted-foreground">Labels</dt>
          <dd>{d.has_label ? "Validated categories on items" : d.label_mode === "ahead" ? `From the labeling rules, ${d.horizon} days ahead` : "From the labeling rules"}</dd>
        </dl>
      )}
    </Panel>
  );
}

const HORIZON_ITEMS = [30, 60, 90, 180].map((n) => ({ value: String(n), label: `${n} days` }));

function RulesPanel() {
  const s = useSettings();
  const info = useDataInfo();
  if (!s.data) return <Panel title="Labeling rules"><p className="text-sm text-muted-foreground">Loading…</p></Panel>;
  const x = s.data;
  // keyed by the saved rules, so the form starts over from them after each save
  return <RulesForm key={[x.obsDays, x.fastDays, x.horizon].join("|")} s={x} d={info.data} />;
}

function RulesForm({ s, d }: { s: Settings; d: DatasetInfo | undefined }) {
  const train = useTrain();
  const [v, setV] = useState({ obsDays: String(s.obsDays), fastDays: String(s.fastDays), horizon: String(s.horizon) });
  const labeled = !!d?.has_label;
  const h = Number(v.horizon);
  const hist = d?.history_days ?? 0;
  const state = labeled
    ? "Your items have validated categories, so these rules aren’t used. They apply only to data without labels."
    : hist - h >= (d?.min_hist ?? 180)
      ? `No validated categories, so these rules label each item by where it stands today. The model learns from sales up to ${h} days earlier, so it predicts ${h} days ahead. Items that fit neither rule are slow-moving.`
      : `No validated categories and ${fmt(hist)} days of history. Predicting ${h} days ahead needs at least ${fmt(h + (d?.min_hist ?? 180))}, so the rules label items from the same sales the model sees. Items that fit neither rule are slow-moving.`;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const run = await train.mutateAsync({ obsDays: Number(v.obsDays), fastDays: Number(v.fastDays), horizon: h as Settings["horizon"] });
      toast.success(`Applied the rules and trained run #${run.id}: ${pct(run.acc)} test accuracy`);
    } catch (err) {
      toast.error(errorText(err));
    }
  }
  return (
    <Panel title="Labeling rules" description={state}>
      <form onSubmit={submit} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
        <Field data-disabled={labeled}>
          <FieldLabel htmlFor="obs">Obsolete after no sale for (days)</FieldLabel>
          <Input id="obs" type="number" min={30} max={1000} disabled={labeled} value={v.obsDays} onChange={(e) => setV((x) => ({ ...x, obsDays: e.target.value }))} />
        </Field>
        <Field data-disabled={labeled}>
          <FieldLabel htmlFor="fast">Fast-moving at sale days in last 90</FieldLabel>
          <Input id="fast" type="number" min={1} max={90} disabled={labeled} value={v.fastDays} onChange={(e) => setV((x) => ({ ...x, fastDays: e.target.value }))} />
        </Field>
        <Field data-disabled={labeled}>
          <FieldLabel>Predict ahead</FieldLabel>
          <Select items={HORIZON_ITEMS} value={v.horizon} disabled={labeled} onValueChange={(x) => x && setV((o) => ({ ...o, horizon: String(x) }))}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{HORIZON_ITEMS.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Button type="submit" variant="outline" className="sm:col-span-3 sm:w-fit" disabled={labeled || train.isPending || !d?.items}>
          {train.isPending && <Spinner />} Apply and retrain
        </Button>
      </form>
    </Panel>
  );
}

const COLUMNS: [string, string, string][] = [
  ["date", "Yes", "Sale date: YYYY-MM-DD, MM/DD/YYYY or DD/MM/YYYY (detected from the data)"],
  ["item_id", "Yes", "SKU or item code"],
  ["quantity", "Yes", "Units sold. Use 0 to list an item that never sold"],
  ["item_name", "No", "Display name"],
  ["category", "No", "Product group"],
  ["stock_on_hand", "No", "Current units in stock; the last value per item counts. Adds days of cover and turnover as features"],
  ["unit_cost", "No", "Cost per unit in pesos; used for stock value"],
  ["label", "No", "Validated category: Fast-moving, Slow-moving or Obsolete. Without it, the labeling rules are used"],
  ["type", "No", "Transaction type. Only sales count toward demand; other rows (deliveries, adjustments) only update stock and cost"],
];

function ColumnsPanel() {
  return (
    <Panel title="Expected columns" description="One row per sale. Column names are matched loosely, so sku, qty or stock also work."
      action={<div className="flex flex-wrap gap-2">
        <a href="/api/imports/template" className={buttonVariants({ variant: "outline", size: "sm" })}><DownloadIcon /> Template</a>
        <a href="/api/imports/sample.csv" className={buttonVariants({ variant: "outline", size: "sm" })}><DownloadIcon /> Sample CSV</a>
      </div>}>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Column</TableHead>
              <TableHead>Required</TableHead>
              <TableHead>Meaning</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {COLUMNS.map(([c, req, m]) => (
              <TableRow key={c} className="hover:bg-transparent">
                <TableCell><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{c}</code></TableCell>
                <TableCell>{req}</TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">{m}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Panel>
  );
}

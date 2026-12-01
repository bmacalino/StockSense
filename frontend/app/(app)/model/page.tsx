"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { TextureCard } from "@/components/ui/texture-card";
import { GradientHeading } from "@/components/ui/gradient-heading";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { LoadError, NoData, PageHeader, PageSkeleton, Panel } from "@/components/page";
import { CategoryBadge } from "@/components/pills";
import { useActivateRun, useDeleteRun, useRun, useRuns, useSettings, useStartCV, useTrain } from "@/lib/queries";
import { errorText } from "@/lib/api";
import { CLASSES, day, fmt, pct, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Run, Settings } from "@/lib/types";

export default function ModelPage() {
  const runs = useRuns();
  const activeId = runs.data?.find((r) => r.is_active)?.id ?? runs.data?.[0]?.id ?? null;
  // a run picked from the history, remembered with the run that was in use when it was picked
  const [picked, setPicked] = useState<{ id: number; under: number | null } | null>(null);
  // show the run in use, unless another run (that still exists) was picked since it was put in use
  const id = picked && picked.under === activeId && runs.data?.some((r) => r.id === picked.id) ? picked.id : activeId;
  const setSelected = (rid: number) => setPicked({ id: rid, under: activeId });
  const run = useRun(id);

  if (runs.isPending) return <PageSkeleton />;
  if (runs.isError) return <LoadError error={runs.error} />;
  const head = (desc?: string) => <PageHeader title="Model performance" description={desc ?? "Random forest evaluated on a held-out test set the model never saw during training."} />;
  if (!runs.data.length)
    return (
      <>
        {head()}
        <div className="space-y-4">
          <NoData what="No model trained yet" />
          <TrainSettings />
        </div>
      </>
    );
  const r = run.data;
  return (
    <>
      {head(r ? `Run #${r.id}: trained on ${fmt(r.n_train)} items and tested on ${fmt(r.n_test)} held-out items in ${fmt(r.duration_ms)} ms, from sales up to ${day(r.ref_day)}.` : undefined)}
      <div className="space-y-4">
        {run.isPending ? <PageSkeleton /> : run.isError ? <LoadError error={run.error} /> : r && <RunView r={r} />}
        <TrainSettings />
        <RunHistory runs={runs.data} selected={id} onSelect={setSelected} />
      </div>
    </>
  );
}

function RunView({ r }: { r: Run }) {
  const m = r.metrics!;
  return (
    <>
      <TextureCard>
        <div className="grid gap-6 p-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
          <div>
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              Run #{r.id} {r.is_active ? <Badge variant="secondary">In use</Badge> : <Badge variant="outline">Not in use</Badge>}
            </div>
            <GradientHeading size="xl" weight="semi" className="pb-1">{pct(m.acc)}</GradientHeading>
            <div className="text-sm text-muted-foreground">test accuracy on {fmt(m.n)} items</div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Mini k="Precision" v={pct(m.mp)} h="Macro average" />
            <Mini k="Recall" v={pct(m.mr)} h="Macro average" />
            <Mini k="F1-score" v={pct(m.mf)} h="Macro average" />
            <Mini k="Out-of-bag accuracy" v={pct(m.oob)} h="Training items each tree skipped" />
          </div>
        </div>
      </TextureCard>
      <ModeNote r={r} />
      <Comparison r={r} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Confusion matrix" description="Rows are the true category, columns what the model predicted. The diagonal is correct.">
          <Confusion cm={m.cm} />
        </Panel>
        <Panel title="Per-category results">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Precision</TableHead>
                  <TableHead className="text-right">Recall</TableHead>
                  <TableHead className="text-right">F1</TableHead>
                  <TableHead className="text-right">Test items</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {m.per.map((p, k) => (
                  <TableRow key={k} className="hover:bg-transparent">
                    <TableCell><CategoryBadge k={k as 0 | 1 | 2} /></TableCell>
                    <TableCell className="text-right tabular-nums">{pct(p.pr)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(p.rc)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(p.f1)}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.support}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Precision: of the items predicted in a category, how many truly belong. Recall: of the items truly in a category, how many the model found.</p>
        </Panel>
      </div>
      <Panel title="What drives the classification" description={`Feature importance: how much each feature reduces impurity (Gini) across all ${r.params.trees} trees.`}>
        <Importance r={r} />
      </Panel>
    </>
  );
}

function Mini({ k, v, h }: { k: string; v: string; h: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{k}</div>
      <div className="text-xl font-semibold text-foreground">{v}</div>
      <div className="text-[11px] text-muted-foreground">{h}</div>
    </div>
  );
}

function ModeNote({ r }: { r: Run }) {
  if (r.mode === "given")
    return (
      <Alert className="border-primary/30 bg-primary/5">
        <InfoIcon className="text-primary" />
        <AlertDescription className="text-foreground">Labels are the validated categories in your data, so these scores measure how well the model matches your inventory staff’s judgement.</AlertDescription>
      </Alert>
    );
  if (r.mode === "ahead")
    return (
      <Alert className="border-primary/30 bg-primary/5">
        <InfoIcon className="text-primary" />
        <AlertDescription className="text-foreground">
          The model learned from each item’s sales up to {day(r.cutoff_day)} and was scored against the category the labeling rules gave it {r.horizon} days later, on {day(r.ref_day)}. It never saw those later sales, so these scores measure real prediction. Predictions elsewhere look {r.horizon} days ahead from today’s sales.
        </AlertDescription>
      </Alert>
    );
  return (
    <Alert className="border-slow/40 bg-slow/8">
      <TriangleAlertIcon className="text-slow" />
      <AlertDescription className="text-foreground">
        These labels come from the labeling rules applied to the same sales the model sees, so the scores will look high. The two features the rules use are left out, but others still follow them closely. With more history StockSense would learn from the past instead, or add validated categories to your items.
      </AlertDescription>
    </Alert>
  );
}

function Comparison({ r }: { r: Run }) {
  const b = r.baselines!;
  const cv = r.cv;
  const start = useStartCV();
  const [k, setK] = useState<5 | 10>(5);
  const methods: [keyof typeof b & ("rf" | "dt" | "rl" | "mj"), string][] = [
    ["rf", "Random forest (this model)"],
    ["dt", "Single decision tree"],
    ...(b.rl ? [["rl", r.mode === "ahead" ? "Category stays the same" : "Labeling rules"] as ["rl", string]] : []),
    ["mj", `Always “${CLASSES[b.maj]}”`],
  ];
  const bestT = Math.max(...methods.map(([m]) => b[m]!.mf));
  const cvVals = cv ? methods.map(([m]) => cv.sum[m]?.f1.mu ?? -1) : [];
  const bestC = cv ? Math.max(...cvVals) : null;
  const running = r.cv_status === "running";
  const fold = /Fold (\d+) of (\d+)/.exec(r.cv_progress);
  const ms = (s?: { mu: number; sd: number }) => (s ? <>{pct(s.mu)} <span className="text-muted-foreground">± {(s.sd * 100).toFixed(1)}</span></> : "—");
  async function runCV() {
    try {
      await start.mutateAsync({ id: r.id, k });
    } catch (e) {
      toast.error(errorText(e));
    }
  }
  return (
    <Panel title="Compared with simpler methods"
      description={`If the random forest can’t beat these, it isn’t adding anything. All methods are scored on the same items.${r.mode === "rules" ? " The labeling rules are left out because they made the labels." : ""}`}>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Method</TableHead>
              <TableHead className="text-right">Test accuracy</TableHead>
              <TableHead className="text-right">Test F1</TableHead>
              <TableHead className="text-right">{cv ? `${cv.k}-fold` : "Cross-validated"} accuracy</TableHead>
              <TableHead className="text-right">{cv ? `${cv.k}-fold` : "Cross-validated"} F1</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {methods.map(([m, name]) => (
              <TableRow key={m} className={cn("hover:bg-transparent", m === "rf" && "bg-muted/50")}>
                <TableCell className="font-medium">{name}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(b[m]!.acc)}</TableCell>
                <TableCell className={cn("text-right tabular-nums", b[m]!.mf === bestT && "font-semibold")}>{pct(b[m]!.mf)}</TableCell>
                <TableCell className="text-right tabular-nums">{ms(cv?.sum[m]?.acc)}</TableCell>
                <TableCell className={cn("text-right tabular-nums", cv?.sum[m] && cv.sum[m]!.f1.mu === bestC && "font-semibold")}>{ms(cv?.sum[m]?.f1)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Select items={[{ value: "5", label: "5 folds" }, { value: "10", label: "10 folds" }]} value={String(k)} onValueChange={(v) => v && setK(Number(v) as 5 | 10)}>
          <SelectTrigger className="w-28" aria-label="Folds"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="5">5 folds</SelectItem>
            <SelectItem value="10">10 folds</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={runCV} disabled={running || start.isPending}>
          {(running || start.isPending) && <Spinner />} {cv ? "Run again" : "Run cross-validation"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {running ? r.cv_progress : r.cv_status === "error" ? <span className="text-destructive">{r.cv_progress}</span>
            : cv ? `${cv.folds} folds over all ${fmt(r.n_labeled)} labeled items. ± is the standard deviation across folds.`
              : `Trains ${k} times, so it takes about ${k} times as long as one training.`}
        </span>
      </div>
      {running && fold && <Progress value={(Number(fold[1]) / Number(fold[2])) * 100} className="mt-3 max-w-md" />}
      <p className="mt-4 text-xs text-muted-foreground">
        <b>Single decision tree</b> is one tree using every feature, with the same depth and leaf limits and no voting.{" "}
        {b.rl && (r.mode === "ahead" ? <><b>Category stays the same</b> assumes each item keeps the category the rules gave it {r.horizon} days ago. </> : <><b>Labeling rules</b> applies the rules on the Data page directly, with no learning. </>)}
        <b>Always “{CLASSES[b.maj]}”</b> predicts the most common category for every item. F1 is the macro average. Cross-validation (stratified k-fold) splits the labeled items into k groups, trains on all but one and tests on the one left out, so every item is tested exactly once.
      </p>
    </Panel>
  );
}

function Confusion({ cm }: { cm: number[][] }) {
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[380px] grid-cols-[auto_repeat(3,minmax(0,1fr))] gap-1 text-[13px]">
        <div />
        {CLASSES.map((c) => <div key={c} className="px-1 py-1.5 text-center text-muted-foreground">Predicted<br />{c}</div>)}
        {cm.map((row, i) => {
          const tot = row.reduce((a, b) => a + b, 0);
          return [
            <div key={`h${i}`} className="px-2 py-1.5 text-right text-muted-foreground">Actual<br />{CLASSES[i]}</div>,
            ...row.map((v, j) => {
              const s = tot ? v / tot : 0;
              const col = i === j ? "var(--brand)" : "var(--obs)";
              return (
                <div key={`${i}${j}`} className="rounded-md px-2 py-3 text-center"
                  style={{ background: `color-mix(in oklch, ${col} ${Math.round(s * 70)}%, var(--muted))`, color: s > 0.5 ? "var(--background)" : undefined }}>
                  <div className="text-lg font-semibold">{v}</div>
                  <div className="text-[11px] opacity-80">{tot ? pct(s, 0) : ""}</div>
                </div>
              );
            }),
          ];
        })}
      </div>
    </div>
  );
}

function Importance({ r }: { r: Run }) {
  const feats = [...(r.features ?? [])].sort((a, b) => b.importance - a.importance);
  const max = feats[0]?.importance || 1;
  return (
    <div className="grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-2 text-[13px]">
      {feats.map((f) => (
        <div key={f.key} className="contents">
          <span className="truncate" title={f.label}>{f.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(f.importance / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums">{pct(f.importance)}</span>
        </div>
      ))}
    </div>
  );
}

const TREE_ITEMS = [25, 50, 100, 200, 300].map((n) => ({ value: String(n), label: String(n) }));
const SHARE_ITEMS = [{ value: "0.2", label: "20%" }, { value: "0.25", label: "25%" }, { value: "0.3", label: "30%" }];

function TrainSettings() {
  const s = useSettings();
  if (!s.data) return null;
  const d = s.data;
  // keyed by the saved values, so the form starts over from them after each save
  return <TrainForm key={[d.trees, d.maxDepth, d.minLeaf, d.testShare, d.seed].join("|")} s={d} />;
}

function TrainForm({ s }: { s: Settings }) {
  const train = useTrain();
  const [v, setV] = useState({ trees: String(s.trees), maxDepth: String(s.maxDepth), minLeaf: String(s.minLeaf), testShare: String(s.testShare), seed: String(s.seed) });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const run = await train.mutateAsync({ trees: Number(v.trees), maxDepth: Number(v.maxDepth), minLeaf: Number(v.minLeaf), testShare: Number(v.testShare), seed: Number(v.seed) } as Partial<Settings>);
      toast.success(`Trained run #${run.id}: ${pct(run.acc)} test accuracy`);
    } catch (err) {
      toast.error(errorText(err));
    }
  }
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Panel title="Training settings" description="Change a setting and retrain to compare results. Each training is kept in the run history below, and the newest run is put in use.">
      <form onSubmit={submit} className="grid grid-cols-2 items-end gap-4 md:grid-cols-3 lg:grid-cols-6">
        <Field>
          <FieldLabel>Number of trees</FieldLabel>
          <Select items={TREE_ITEMS} value={v.trees} onValueChange={(x) => x && setV((o) => ({ ...o, trees: String(x) }))}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{TREE_ITEMS.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field><FieldLabel htmlFor="md">Max tree depth</FieldLabel><Input id="md" type="number" min={2} max={30} value={v.maxDepth} onChange={set("maxDepth")} /></Field>
        <Field><FieldLabel htmlFor="ml">Min items per leaf</FieldLabel><Input id="ml" type="number" min={1} max={20} value={v.minLeaf} onChange={set("minLeaf")} /></Field>
        <Field>
          <FieldLabel>Test share</FieldLabel>
          <Select items={SHARE_ITEMS} value={v.testShare} onValueChange={(x) => x && setV((o) => ({ ...o, testShare: String(x) }))}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{SHARE_ITEMS.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field><FieldLabel htmlFor="seed">Random seed</FieldLabel><Input id="seed" type="number" min={0} value={v.seed} onChange={set("seed")} /></Field>
        <Button type="submit" disabled={train.isPending}>{train.isPending && <Spinner />} {train.isPending ? "Training…" : "Retrain model"}</Button>
      </form>
    </Panel>
  );
}

function RunHistory({ runs, selected, onSelect }: { runs: Run[]; selected: number | null; onSelect: (id: number) => void }) {
  const activate = useActivateRun();
  const remove = useDeleteRun();
  const [confirm, setConfirm] = useState<Run | null>(null);
  const MODE = { given: "Validated labels", ahead: "Predict ahead", rules: "Rule labels" } as const;
  return (
    <Panel title="Run history" description="Every training is kept so you can compare settings. The run in use drives predictions across the app.">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Run</TableHead>
              <TableHead>Trained</TableHead>
              <TableHead>Labels</TableHead>
              <TableHead className="text-right">Trees</TableHead>
              <TableHead className="text-right">Depth</TableHead>
              <TableHead className="text-right">Accuracy</TableHead>
              <TableHead className="text-right">F1</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.map((r) => (
              <TableRow key={r.id} className={cn("cursor-pointer", r.id === selected && "bg-muted/60")} onClick={() => onSelect(r.id)}>
                <TableCell className="font-medium">#{r.id} {r.is_active && <Badge variant="secondary" className="ml-1">In use</Badge>}</TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{when(r.created_at)}{r.created_by ? ` · ${r.created_by}` : ""}</TableCell>
                <TableCell>{MODE[r.mode]}</TableCell>
                <TableCell className="text-right tabular-nums">{r.params.trees}</TableCell>
                <TableCell className="text-right tabular-nums">{r.params.maxDepth}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(r.acc)}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(r.f1)}</TableCell>
                <TableCell className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  {!r.is_active && (
                    <>
                      <Button size="xs" variant="outline" disabled={activate.isPending}
                        onClick={async () => { try { await activate.mutateAsync(r.id); toast.success(`Run #${r.id} is now in use`); } catch (e) { toast.error(errorText(e)); } }}>
                        <CheckIcon /> Use
                      </Button>{" "}
                      <Button size="xs" variant="ghost" onClick={() => setConfirm(r)}>Delete</Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete run #{confirm?.id}?</AlertDialogTitle>
            <AlertDialogDescription>Its scores and saved model are removed. This can’t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive"
              onClick={async () => { const r = confirm!; setConfirm(null); try { await remove.mutateAsync(r.id); toast("Run deleted"); } catch (e) { toast.error(errorText(e)); } }}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

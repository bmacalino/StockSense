// Shapes returned by the FastAPI backend (backend/app/routers).

export type Role = "admin" | "staff";
export type Cat = 0 | 1 | 2; // 0 fast, 1 slow, 2 obsolete
export type Mode = "given" | "ahead" | "rules";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  created_at: string | null;
}

export interface Settings {
  trees: number;
  maxDepth: number;
  minLeaf: number;
  testShare: number;
  seed: number;
  obsDays: number;
  fastDays: number;
  horizon: 30 | 60 | 90 | 180;
}

export interface DataInfo {
  items: number;
  first_date: string | null;
  last_date: string | null;
  has_stock: boolean;
  has_cost: boolean;
  has_label: boolean;
  history_days: number;
}

export interface RunSummary {
  id: number;
  mode: Mode;
  horizon: number;
  acc: number | null;
  f1: number | null;
  trees: number;
  ref_day: string | null;
  created_at: string;
}

export interface Base {
  info: DataInfo;
  run: RunSummary | null;
  settings: Settings;
}

export interface Row {
  id: number;
  sku: string;
  name: string;
  category: string;
  stock: number | null;
  cost: number | null;
  value: number | null;
  pred: Cat | null;
  proba: [number, number, number] | null;
  conf: number | null;
  basis: "test" | "oob" | "forest" | "ahead" | null;
  split: "train" | "test" | null;
  label: Cat | null;
  validated_label: Cat | null;
  dsl: number;
  q30: number;
  q90: number;
  q365: number;
  cover: number | null;
}

export interface Dashboard extends Base {
  empty: boolean;
  classified?: number;
  unclassified?: number;
  categories?: { k: Cat; count: number; share: number; value: number | null; median_dsl: number | null; units_90: number }[];
  strip?: { id: number; name: string; pred: Cat; conf: number }[];
  tied?: { id: number; name: string; pred: Cat; value: number; dsl: number }[];
  monthly?: { key: string; units: [number, number, number] }[];
}

export interface ItemsAnalysis extends Base {
  rows: Row[];
}

export interface Item {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit_cost: number | null;
  stock_on_hand: number | null;
  label: Cat | null;
  active: boolean;
}

export interface ItemDetail {
  item: Item;
  ref_day: string;
  mode: Mode | null;
  horizon: number | null;
  analysis?: Row;
  win?: number[];
  features?: { key: string; label: string; value: number | null }[];
}

export interface Evaluation {
  cm: number[][];
  per: { pr: number; rc: number; f1: number; support: number }[];
  acc: number | null;
  mp: number;
  mr: number;
  mf: number;
  n: number;
}

export interface Run {
  id: number;
  created_at: string;
  created_by: string | null;
  mode: Mode;
  horizon: number;
  ref_day: string | null;
  cutoff_day: string | null;
  n_items: number;
  n_train: number;
  n_test: number;
  n_labeled: number;
  duration_ms: number;
  params: Settings;
  is_active: boolean;
  acc: number | null;
  f1: number | null;
  oob: number | null;
  cv_status: "" | "running" | "done" | "error";
  cv_progress: string;
  metrics?: Evaluation & { oob: number | null };
  baselines?: { rf: Evaluation; dt: Evaluation; rl: Evaluation | null; mj: Evaluation; maj: Cat };
  features?: { key: string; label: string; importance: number }[];
  cv?: {
    k: number;
    folds: number;
    sum: Partial<Record<"rf" | "dt" | "rl" | "mj", { acc: { mu: number; sd: number }; f1: { mu: number; sd: number } }>>;
  } | null;
}

export interface DatasetInfo extends DataInfo {
  transactions: number;
  label_mode: Mode;
  min_hist: number;
  horizon: number;
}

export interface ImportSummary {
  file?: string;
  mapping: Record<string, string>;
  rows_total: number;
  sale_rows: number;
  other_rows: number;
  skipped: number;
  errors: { row: number; message: string }[];
  date_order: string;
  date_note: string;
  items: number;
  first_date: string | null;
  last_date: string | null;
  has_stock: boolean;
  has_cost: boolean;
  has_label: boolean;
  preview: { sku: string; name: string; category: string; sale_days: number; units: number; stock: number | null; cost: number | null; label: Cat | null }[];
}

export interface ImportResult {
  items_created: number;
  items_updated: number;
  transactions: number;
  summary: ImportSummary;
  trained?: boolean;
  train_error?: string;
  run?: Run;
}

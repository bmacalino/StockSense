export const CLASSES = ["Fast-moving", "Slow-moving", "Obsolete"] as const;
export const CAT_KEYS = ["fast", "slow", "obs"] as const;

const nf = new Map<number, Intl.NumberFormat>();
export function fmt(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return "—";
  let f = nf.get(digits);
  if (!f) {
    f = new Intl.NumberFormat("en-PH", { maximumFractionDigits: digits, minimumFractionDigits: digits });
    nf.set(digits, f);
  }
  return f.format(n);
}

export const peso = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : "₱" + fmt(Math.round(n)));
export const pct = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? "—" : (x * 100).toFixed(d) + "%");

export function day(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" }) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-PH", { ...opts, timeZone: "UTC" });
}

/** Server timestamps are UTC; SQLite drops the offset, so add it back when missing. */
const utc = (iso: string) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : iso + "Z");

export function when(iso: string | null | undefined) {
  if (!iso) return "—";
  return utc(iso).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

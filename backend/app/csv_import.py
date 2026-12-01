"""Reading transaction CSVs. A port of buildDataset() in stocksense.html, with stricter dates.

Differences from the prototype:
- Dates are checked: 31/02/2026 or month 13 is reported as an error instead of rolling into another month,
  and day-first files (DD/MM/YYYY) are detected from the data.
- Rows that are not sales (deliveries, adjustments) still update an item's stock and cost.
  Only sales are stored and fed to the model.
"""
import csv
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime

from .ml.days import from_day, to_day

ALIAS = {
    "id": ["item_id", "sku", "item_code", "code", "product_id", "product_code", "id"],
    "name": ["item_name", "name", "product", "product_name", "description", "item"],
    "date": ["date", "transaction_date", "sale_date", "txn_date", "trans_date"],
    "qty": ["quantity", "qty", "quantity_sold", "units", "qty_sold", "units_sold"],
    "category": ["category", "group", "department", "product_category"],
    "cost": ["unit_cost", "cost", "unit_price", "price"],
    "stock": ["stock_on_hand", "stock", "on_hand", "soh", "current_stock", "stock_qty"],
    "label": ["label", "class", "movement", "movement_class", "fsn", "fsn_class"],
    "type": ["type", "transaction_type", "txn_type"],
}
FIELD_NAMES = {"id": "item_id", "name": "item_name", "date": "date", "qty": "quantity", "category": "category",
               "cost": "unit_cost", "stock": "stock_on_hand", "label": "label", "type": "type"}

SALE_RE = re.compile(r"sale|sold|out|issue|dispatch|pos\b")
ISO_RE = re.compile(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[ T])")
YEAR_LAST_RE = re.compile(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:$|[ T])")
TEXT_FORMATS = ["%b %d, %Y", "%B %d, %Y", "%b %d %Y", "%B %d %Y", "%d %b %Y", "%d %B %Y", "%d-%b-%Y", "%d-%b-%y"]

MAX_ERRORS = 50


class CSVError(Exception):
    pass


@dataclass
class ParsedItem:
    sku: str
    name: str
    category: str = ""
    cost: float | None = None
    stock: float | None = None
    label: int | None = None
    sales: dict[int, float] = field(default_factory=dict)


@dataclass
class ParseResult:
    items: dict[str, ParsedItem]
    mapping: dict[str, str]       # field -> the header it was read from
    rows_total: int
    sale_rows: int
    other_rows: int               # deliveries and other non-sale rows
    skipped: int
    errors: list[dict]            # [{row, message}], first MAX_ERRORS only
    date_order: str               # "year first", "month first", "day first"
    date_note: str
    min_day: int | None
    max_day: int | None

    def summary(self) -> dict:
        items = list(self.items.values())
        return {
            "mapping": self.mapping, "rows_total": self.rows_total, "sale_rows": self.sale_rows,
            "other_rows": self.other_rows, "skipped": self.skipped, "errors": self.errors,
            "date_order": self.date_order, "date_note": self.date_note,
            "items": len(items),
            "first_date": from_day(self.min_day).isoformat() if self.min_day is not None else None,
            "last_date": from_day(self.max_day).isoformat() if self.max_day is not None else None,
            "has_stock": any(i.stock is not None for i in items), "has_cost": any(i.cost is not None for i in items),
            "has_label": any(i.label is not None for i in items),
            "preview": [{"sku": i.sku, "name": i.name, "category": i.category, "sale_days": len(i.sales),
                         "units": sum(i.sales.values()), "stock": i.stock, "cost": i.cost, "label": i.label} for i in items[:8]],
        }


def map_columns(header: list[str]) -> dict[str, int]:
    norm = [re.sub(r"[\s-]+", "_", h.strip().lower()) for h in header]
    m = {}
    for key, aliases in ALIAS.items():
        for a in aliases:
            if a in norm:
                m[key] = norm.index(a)
                break
    return m


def parse_num(s) -> float | None:
    s = re.sub(r"(?i)php|[₱,\s]", "", str(s if s is not None else ""))
    if not s:
        return None
    try:
        v = float(s)
    except ValueError:
        return None
    return v if v == v and v not in (float("inf"), float("-inf")) else None


def norm_label(s) -> int | None:
    s = str(s or "").strip().lower()
    if not s:
        return None
    if re.search(r"^f\b|fast", s):
        return 0
    if re.search(r"^s\b|slow", s):
        return 1
    if re.search(r"^[on]\b|obs|non|dead", s):
        return 2
    return None


def detect_order(values: list[str]) -> tuple[str, str]:
    """For dates like 03/04/2026, decide month first or day first from the values that can only be one."""
    first_big = second_big = False
    for v in values:
        m = YEAR_LAST_RE.match(v.strip())
        if m:
            a, b = int(m.group(1)), int(m.group(2))
            first_big |= a > 12
            second_big |= b > 12
    if first_big and not second_big:
        return "day first", "Dates like 25/10/2026 show the day comes first (DD/MM/YYYY)."
    if second_big and not first_big:
        return "month first", "Dates like 10/25/2026 show the month comes first (MM/DD/YYYY)."
    if first_big and second_big:
        return "month first", "Some dates put the day first and others the month first. Read as MM/DD/YYYY; rows that don’t fit are listed as errors."
    return "month first", ""


def parse_date(s: str, order: str) -> tuple[int | None, str | None]:
    s = str(s or "").strip()
    if not s:
        return None, "no date"
    try:
        m = ISO_RE.match(s)
        if m:
            return to_day(date(int(m.group(1)), int(m.group(2)), int(m.group(3)))), None
        m = YEAR_LAST_RE.match(s)
        if m:
            a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            mo, d = (b, a) if order == "day first" else (a, b)
            return to_day(date(y, mo, d)), None
    except ValueError:
        return None, f"“{s}” is not a real date"
    for fmt in TEXT_FORMATS:
        try:
            return to_day(datetime.strptime(s, fmt).date()), None
        except ValueError:
            pass
    return None, f"can’t read the date “{s}”"


def read_rows(text: str) -> list[list[str]]:
    text = text.lstrip("﻿")
    rows = list(csv.reader(io.StringIO(text)))
    return [r for r in rows if not (len(r) == 0 or (len(r) == 1 and not r[0].strip()))]


def parse_csv(text: str) -> ParseResult:
    rows = read_rows(text)
    if len(rows) < 2:
        raise CSVError("The file has no data rows.")
    header, body = rows[0], rows[1:]
    m = map_columns(header)
    miss = [n for k, n in (("date", "date"), ("qty", "quantity")) if k not in m]
    if "id" not in m and "name" not in m:
        miss.append("item_id")
    if miss:
        raise CSVError(f"Missing required column{'s' if len(miss) > 1 else ''}: {', '.join(miss)}. "
                       f"Found: {', '.join(h.strip() for h in header)}")

    def cell(r: list[str], key: str) -> str:
        i = m.get(key)
        return r[i].strip() if i is not None and i < len(r) else ""

    order, note = detect_order([cell(r, "date") for r in body])
    if any(ISO_RE.match(cell(r, "date")) for r in body[:50]) and not note:
        order = "year first"
    items: dict[str, ParsedItem] = {}
    errors: list[dict] = []
    skipped = sale_rows = other_rows = 0
    min_d = max_d = None

    def err(rown: int, msg: str):
        nonlocal skipped
        skipped += 1
        if len(errors) < MAX_ERRORS:
            errors.append({"row": rown, "message": msg})

    for n, r in enumerate(body, start=2):
        sku = cell(r, "id") or cell(r, "name")
        if not sku:
            err(n, "no item id")
            continue
        day, derr = parse_date(cell(r, "date"), order)
        if day is None:
            err(n, derr or "no date")
            continue
        t = cell(r, "type").lower()
        kind = "sale" if not t or SALE_RE.search(t) else "other"
        q = parse_num(cell(r, "qty"))
        if q is None and kind != "other":
            err(n, f"quantity “{cell(r, 'qty')}” is not a number")
            continue
        it = items.get(sku)
        if it is None:
            it = items[sku] = ParsedItem(sku=sku, name=sku)
        if cell(r, "name"):
            it.name = cell(r, "name")
        if cell(r, "category"):
            it.category = cell(r, "category")
        for key, attr in (("cost", "cost"), ("stock", "stock")):
            v = parse_num(cell(r, key))
            if v is not None:
                setattr(it, attr, v)
        lab = norm_label(cell(r, "label"))
        if lab is not None:
            it.label = lab
        if kind == "sale":
            if q > 0:
                it.sales[day] = it.sales.get(day, 0) + q
            sale_rows += 1
            min_d = day if min_d is None else min(min_d, day)
            max_d = day if max_d is None else max(max_d, day)
        else:
            other_rows += 1
    if not items:
        raise CSVError("No usable rows. Check that dates and quantities are filled in."
                       + (f" First problem, row {errors[0]['row']}: {errors[0]['message']}." if errors else ""))
    mapping = {FIELD_NAMES[k]: header[i].strip() for k, i in m.items()}
    return ParseResult(items, mapping, len(body), sale_rows, other_rows, skipped, errors, order, note, min_d, max_d)


TEMPLATE = (
    "date,item_id,item_name,category,quantity,unit_cost,stock_on_hand,label\n"
    "2026-10-01,SKU-1001,Instant coffee 3-in-1,Beverages,12,11,240,Fast-moving\n"
    "2026-10-02,SKU-2001,Padlock 40mm,Hardware,1,180,14,Slow-moving\n"
)

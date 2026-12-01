"""Builds the current picture of every item from the database: its features and the active model's
prediction. Used by the dashboard, items and export endpoints."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func
from sqlmodel import Session, select

from .ml.days import from_day, to_day
from .ml.features import featurize
from .ml.pipeline import ItemInput
from .models import Item, ModelRun, Prediction, Transaction
from .settings_store import get_settings


@dataclass
class Snapshot:
    items: list[Item]
    sales: dict[int, dict[int, float]]  # item id -> day -> units sold
    min_d: int
    ref: int  # the latest day with a sale: features describe the items as of this day
    has_sales: bool

    @property
    def has_stock(self):
        return any(i.stock_on_hand is not None for i in self.items)

    @property
    def has_cost(self):
        return any(i.unit_cost is not None for i in self.items)

    @property
    def has_label(self):
        return any(i.label is not None for i in self.items)

    def inputs(self) -> list[ItemInput]:
        return [ItemInput(i.id, self.sales.get(i.id, {}), i.stock_on_hand, i.label) for i in self.items]

    def info(self) -> dict:
        return {"items": len(self.items), "first_date": from_day(self.min_d).isoformat() if self.has_sales else None,
                "last_date": from_day(self.ref).isoformat() if self.has_sales else None,
                "has_stock": self.has_stock, "has_cost": self.has_cost, "has_label": self.has_label,
                "history_days": self.ref - self.min_d if self.has_sales else 0}


def load_snapshot(session: Session) -> Snapshot:
    items = list(session.exec(select(Item).where(Item.active == True).order_by(Item.id)).all())  # noqa: E712
    q = (select(Transaction.item_id, Transaction.date, func.sum(Transaction.quantity))
         .where(Transaction.quantity > 0)
         .group_by(Transaction.item_id, Transaction.date))
    sales: dict[int, dict[int, float]] = defaultdict(dict)
    lo = hi = None
    for item_id, d, qty in session.exec(q).all():
        day = to_day(d)
        sales[item_id][day] = float(qty)
        lo = day if lo is None else min(lo, day)
        hi = day if hi is None else max(hi, day)
    today = to_day(date.today())
    return Snapshot(items, dict(sales), lo if lo is not None else today, hi if hi is not None else today, lo is not None)


def active_run(session: Session) -> ModelRun | None:
    return session.exec(select(ModelRun).where(ModelRun.is_active == True)).first()  # noqa: E712


@dataclass
class Analysis:
    snap: Snapshot
    settings: dict
    run: ModelRun | None
    rows: list[dict]


def analyze(session: Session) -> Analysis:
    snap = load_snapshot(session)
    run = active_run(session)
    preds = {p.item_id: p for p in session.exec(select(Prediction).where(Prediction.run_id == run.id)).all()} if run else {}
    rows = []
    for it in snap.items:
        p = preds.get(it.id)
        rows.append({
            "item": it, "f": featurize(snap.sales.get(it.id, {}), it.stock_on_hand, snap.ref, snap.min_d),
            "pred": p.pred if p else None, "proba": [p.p_fast, p.p_slow, p.p_obs] if p else None,
            "basis": p.basis if p else None, "split": p.split if p else None, "run_label": p.label if p else None,
            "value": it.stock_on_hand * it.unit_cost if it.stock_on_hand is not None and it.unit_cost is not None else None,
        })
    return Analysis(snap, get_settings(session), run, rows)


def row_json(r: dict) -> dict:
    it, f = r["item"], r["f"]
    return {
        "id": it.id, "sku": it.sku, "name": it.name, "category": it.category,
        "stock": it.stock_on_hand, "cost": it.unit_cost, "value": r["value"],
        "pred": r["pred"], "proba": r["proba"], "conf": max(r["proba"]) if r["proba"] else None,
        "basis": r["basis"], "split": r["split"], "label": r["run_label"], "validated_label": it.label,
        "dsl": f["dsl"], "q30": f["q30"], "q90": f["q90"], "q365": f["q365"], "cover": f["cover"],
    }

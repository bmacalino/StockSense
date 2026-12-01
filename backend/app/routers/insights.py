"""Read-only views built from the current analysis: dashboard, items and the classification export."""
import csv
import io

from fastapi import APIRouter
from fastapi.responses import Response

from ..analysis import Analysis, analyze, row_json
from ..deps import SessionDep, UserDep
from ..ml.days import from_day
from ..ml.features import CLASSES

router = APIRouter(tags=["insights"])


def run_summary(a: Analysis) -> dict | None:
    r = a.run
    if not r:
        return None
    return {"id": r.id, "mode": r.mode, "horizon": r.horizon, "acc": r.metrics.get("acc"), "f1": r.metrics.get("mf"),
            "trees": r.params.get("trees"), "ref_day": r.ref_day.isoformat() if r.ref_day else None,
            "created_at": r.created_at.isoformat()}


def base(a: Analysis) -> dict:
    return {"info": a.snap.info(), "run": run_summary(a), "settings": a.settings}


@router.get("/dashboard")
def dashboard(_: UserDep, session: SessionDep):
    a = analyze(session)
    rows, snap = a.rows, a.snap
    out = base(a)
    if not rows:
        return {**out, "empty": True}
    classified = [r for r in rows if r["pred"] is not None]
    n = len(classified) or 1
    with_value = snap.has_stock and snap.has_cost

    def med(v):
        v = sorted(v)
        return v[len(v) // 2] if v else None

    cats = []
    for k in range(3):
        g = [r for r in classified if r["pred"] == k]
        cats.append({"k": k, "count": len(g), "share": len(g) / n,
                     "value": sum(r["value"] or 0 for r in g) if with_value else None,
                     "median_dsl": med([r["f"]["dsl"] for r in g]), "units_90": sum(r["f"]["q90"] for r in g)})
    strip = [{"id": r["item"].id, "name": r["item"].name, "pred": r["pred"], "conf": max(r["proba"])}
             for r in sorted(classified, key=lambda r: (r["pred"], -max(r["proba"])))]
    tied = sorted([r for r in classified if r["pred"] > 0 and (r["value"] or 0) > 0], key=lambda r: -r["value"])[:6] if with_value else []
    # units per month for the 12 months up to the latest data day, by predicted category
    ref = from_day(snap.ref)
    ref_m = ref.year * 12 + ref.month - 1
    months = [{"key": f"{(ref_m - 11 + i) // 12}-{(ref_m - 11 + i) % 12 + 1:02d}", "units": [0.0, 0.0, 0.0]} for i in range(12)]
    for r in classified:
        for d, q in snap.sales.get(r["item"].id, {}).items():
            dt = from_day(d)
            i = 11 - (ref_m - (dt.year * 12 + dt.month - 1))
            if 0 <= i < 12:
                months[i]["units"][r["pred"]] += q
    return {**out, "empty": False, "classified": len(classified), "unclassified": len(rows) - len(classified),
            "categories": cats, "strip": strip,
            "tied": [{"id": r["item"].id, "name": r["item"].name, "pred": r["pred"], "value": r["value"], "dsl": r["f"]["dsl"]} for r in tied],
            "monthly": months}


@router.get("/analysis/items")
def analysis_items(_: UserDep, session: SessionDep):
    a = analyze(session)
    return {**base(a), "rows": [row_json(r) for r in a.rows]}


@router.get("/export/classifications.csv")
def export_classifications(_: UserDep, session: SessionDep):
    a = analyze(session)
    basis = {"oob": "out-of-bag", "test": "held-out test", "forest": "full forest",
             "ahead": f"{a.run.horizon} days ahead" if a.run else "ahead", None: ""}
    h = ["item_id", "item_name", "category", "predicted_category", "confidence", "prob_fast", "prob_slow", "prob_obsolete",
         "prediction_basis", "label", "split", "days_since_last_sale", "units_90d", "units_365d", "stock_on_hand",
         "days_of_cover", "unit_cost", "stock_value"]
    r_ = lambda v: "" if v is None else round(v)
    out = []
    for r in a.rows:
        it, f, pr = r["item"], r["f"], r["proba"]
        out.append([it.sku, it.name, it.category, CLASSES[r["pred"]] if r["pred"] is not None else "",
                    f"{max(pr):.3f}" if pr else "", *([f"{v:.3f}" for v in pr] if pr else ["", "", ""]), basis[r["basis"]],
                    CLASSES[r["run_label"]] if r["run_label"] is not None else "", r["split"] or "", f["dsl"], r_(f["q90"]),
                    r_(f["q365"]), "" if it.stock_on_hand is None else it.stock_on_hand, r_(f["cover"]),
                    "" if it.unit_cost is None else it.unit_cost, r_(r["value"])])
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(h)
    w.writerows(out)
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="stocksense-classifications.csv"'})


@router.get("/health", include_in_schema=False)
def health():
    return {"ok": True}

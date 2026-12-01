"""Operations that change data: importing, training, cross-validation."""
from datetime import date, timedelta

import joblib
from sqlalchemy import delete, insert
from sqlmodel import Session, select

from .analysis import load_snapshot
from .config import MODEL_DIR
from .csv_import import ParseResult, parse_csv, read_rows
from .db import engine
from .ml.days import from_day
from .ml.pipeline import TrainError, cross_validate, prepare, train
from .models import Item, ModelRun, Prediction, Transaction, User
from .sample_data import HEADER, sample_rows
from .settings_store import get_settings


def clear_data(session: Session) -> None:
    """Remove items, sales and model runs. Users and settings stay."""
    for f in MODEL_DIR.glob("run_*.joblib"):
        f.unlink(missing_ok=True)
    for model in (Prediction, ModelRun, Transaction, Item):
        session.exec(delete(model))
    session.commit()


def import_parsed(session: Session, res: ParseResult, replace: bool) -> dict:
    if replace:
        clear_data(session)
    existing = {i.sku: i for i in session.exec(select(Item)).all()}
    created = updated = 0
    for p in res.items.values():
        it = existing.get(p.sku)
        if it is None:
            it = Item(sku=p.sku, name=p.name)
            session.add(it)
            existing[p.sku] = it
            created += 1
        else:
            updated += 1
            it.active = True
        it.name = p.name or it.name
        if p.category:
            it.category = p.category
        for attr, val in (("unit_cost", p.cost), ("stock_on_hand", p.stock), ("label", p.label)):
            if val is not None:
                setattr(it, attr, val)
    session.flush()
    tx = []
    for p in res.items.values():
        iid = existing[p.sku].id
        tx += [{"item_id": iid, "date": from_day(d), "quantity": q} for d, q in p.sales.items()]
    for i in range(0, len(tx), 5000):
        session.execute(insert(Transaction), tx[i:i + 5000])
    session.commit()
    return {"items_created": created, "items_updated": updated, "transactions": len(tx)}


def sample_csv(end: date | None = None) -> str:
    import csv
    import io
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(HEADER)
    w.writerows(sample_rows(end=end) if end else sample_rows())
    return buf.getvalue()


def load_sample(session: Session) -> dict:
    """Replace all data with the sample store, shifted so its last day is yesterday."""
    res = parse_csv(sample_csv(end=date.today() - timedelta(days=1)))
    out = import_parsed(session, res, replace=True)
    return {**out, "summary": res.summary()}


def run_json(r: ModelRun, users: dict[int, User] | None = None, full: bool = True) -> dict:
    d = {"id": r.id, "created_at": r.created_at.isoformat(), "created_by": (users or {}).get(r.created_by).name
         if users and r.created_by in users else None, "mode": r.mode, "horizon": r.horizon,
         "ref_day": r.ref_day.isoformat() if r.ref_day else None,
         "cutoff_day": r.cutoff_day.isoformat() if r.cutoff_day else None,
         "n_items": r.n_items, "n_train": r.n_train, "n_test": r.n_test, "n_labeled": r.n_labeled,
         "duration_ms": r.duration_ms, "params": r.params, "is_active": r.is_active,
         "acc": r.metrics.get("acc"), "f1": r.metrics.get("mf"), "oob": r.metrics.get("oob"),
         "cv_status": r.cv_status, "cv_progress": r.cv_progress}
    if full:
        d.update(metrics=r.metrics, baselines=r.baselines, features=r.features, cv=r.cv)
    return d


def train_and_save(session: Session, user: User | None, overrides: dict | None = None) -> ModelRun:
    s = {**get_settings(session), **(overrides or {})}
    snap = load_snapshot(session)
    if not snap.items:
        raise TrainError("There are no items yet. Import a CSV or load the sample data first.")
    if not snap.has_sales:
        raise TrainError("There are no sales recorded yet, so there is nothing to learn from.")
    p = prepare(snap.inputs(), snap.min_d, snap.ref, s)
    out = train(p, s)
    run = ModelRun(created_by=user.id if user else None, params=out.params, mode=p.mode, horizon=p.horizon,
                   ref_day=from_day(p.ref), cutoff_day=from_day(p.cutoff), n_items=len(p.rows), n_train=out.n_train,
                   n_test=out.n_test, n_labeled=out.n_lab, duration_ms=out.duration_ms, metrics=out.metrics,
                   baselines=out.baselines,
                   features=[{"key": f.key, "label": f.label, "importance": imp} for f, imp in zip(p.feats, out.importance)])
    session.add(run)
    session.flush()
    path = MODEL_DIR / f"run_{run.id}.joblib"
    joblib.dump({"model": out.model, "features": [f.key for f in p.feats], "mode": p.mode}, path)
    run.model_path = path.name
    session.execute(insert(Prediction), [
        {"run_id": run.id, "item_id": pr["item_id"], "pred": pr["pred"], "p_fast": pr["proba"][0], "p_slow": pr["proba"][1],
         "p_obs": pr["proba"][2], "basis": pr["basis"], "split": pr["split"], "label": pr["label"]} for pr in out.predictions])
    activate(session, run)
    session.commit()
    session.refresh(run)
    return run


def activate(session: Session, run: ModelRun) -> None:
    for other in session.exec(select(ModelRun).where(ModelRun.is_active == True)).all():  # noqa: E712
        other.is_active = False
    run.is_active = True


def run_cv_task(run_id: int, k: int) -> None:
    """Background task: k-fold cross-validation with the run's settings on the current data."""
    with Session(engine) as session:
        run = session.get(ModelRun, run_id)
        if not run:
            return
        try:
            s = {**get_settings(session), **run.params}
            snap = load_snapshot(session)
            p = prepare(snap.inputs(), snap.min_d, snap.ref, s)

            def progress(f, total):
                run.cv_progress = f"Fold {f} of {total}"
                session.add(run)
                session.commit()

            run.cv = cross_validate(p, s, k, progress)
            run.cv_status = "done"
            run.cv_progress = ""
        except TrainError as e:
            run.cv_status = "error"
            run.cv_progress = str(e)
        except Exception as e:  # keep the run usable whatever happens
            run.cv_status = "error"
            run.cv_progress = f"Cross-validation failed: {e}"
        session.add(run)
        session.commit()


__all__ = ["clear_data", "import_parsed", "load_sample", "sample_csv", "train_and_save", "activate", "run_cv_task",
           "run_json", "read_rows"]

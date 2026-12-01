"""Training runs: train, list, compare, activate, cross-validate."""
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel, ValidationError
from sqlmodel import select

from ..config import MODEL_DIR
from ..deps import AdminDep, SessionDep
from ..ml.pipeline import TrainError
from ..models import ModelRun, User
from ..services import activate, run_cv_task, run_json, train_and_save
from ..settings_store import save_settings

router = APIRouter(prefix="/model", tags=["model"])


class TrainIn(BaseModel):
    trees: int | None = None
    maxDepth: int | None = None
    minLeaf: int | None = None
    testShare: float | None = None
    seed: int | None = None
    obsDays: int | None = None
    fastDays: int | None = None
    horizon: int | None = None


class CVIn(BaseModel):
    k: Literal[5, 10] = 5


def _users(session) -> dict[int, User]:
    return {u.id: u for u in session.exec(select(User)).all()}


@router.post("/train")
def train(body: TrainIn, user: AdminDep, session: SessionDep):
    changes = body.model_dump(exclude_none=True)
    if changes:
        try:
            save_settings(session, changes)
        except ValidationError as e:
            raise HTTPException(422, e.errors()[0]["msg"])
    try:
        run = train_and_save(session, user)
    except TrainError as e:
        session.rollback()
        raise HTTPException(400, str(e))
    return run_json(run, _users(session))


@router.get("/runs")
def runs(_: AdminDep, session: SessionDep):
    users = _users(session)
    return [run_json(r, users, full=False) for r in session.exec(select(ModelRun).order_by(ModelRun.id.desc())).all()]


@router.get("/runs/{run_id}")
def run_detail(run_id: int, _: AdminDep, session: SessionDep):
    r = session.get(ModelRun, run_id)
    if not r:
        raise HTTPException(404, "Run not found.")
    return run_json(r, _users(session))


@router.post("/runs/{run_id}/activate")
def activate_run(run_id: int, _: AdminDep, session: SessionDep):
    r = session.get(ModelRun, run_id)
    if not r:
        raise HTTPException(404, "Run not found.")
    activate(session, r)
    session.commit()
    return run_json(r, _users(session), full=False)


@router.post("/runs/{run_id}/cv", status_code=202)
def start_cv(run_id: int, body: CVIn, background: BackgroundTasks, _: AdminDep, session: SessionDep):
    r = session.get(ModelRun, run_id)
    if not r:
        raise HTTPException(404, "Run not found.")
    if r.cv_status == "running":
        raise HTTPException(409, "Cross-validation is already running for this run.")
    r.cv_status, r.cv_progress = "running", f"Starting {body.k}-fold cross-validation…"
    session.add(r)
    session.commit()
    background.add_task(run_cv_task, run_id, body.k)
    return {"ok": True}


@router.delete("/runs/{run_id}")
def delete_run(run_id: int, _: AdminDep, session: SessionDep):
    r = session.get(ModelRun, run_id)
    if not r:
        raise HTTPException(404, "Run not found.")
    if r.is_active:
        raise HTTPException(400, "This run is in use. Activate another run first.")
    if r.model_path:
        (MODEL_DIR / r.model_path).unlink(missing_ok=True)
    session.delete(r)
    session.commit()
    return {"ok": True}

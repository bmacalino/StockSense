"""CSV import, sample data and dataset info."""
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import func
from sqlmodel import select

from ..analysis import load_snapshot
from ..csv_import import TEMPLATE, CSVError, parse_csv
from ..deps import AdminDep, SessionDep, UserDep
from ..ml.pipeline import MIN_HIST, TrainError
from ..models import Transaction
from ..services import import_parsed, load_sample, run_json, sample_csv, train_and_save
from ..settings_store import get_settings

router = APIRouter(tags=["data"])

MAX_BYTES = 25 * 1024 * 1024


async def _read(file: UploadFile) -> str:
    raw = await file.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "The file is larger than 25 MB. Split it into smaller files and import them one at a time.")
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    raise HTTPException(400, "Couldn’t read the file’s text encoding. Save it as CSV UTF-8 and try again.")


def _train_after(session, user) -> dict:
    try:
        run = train_and_save(session, user)
        return {"trained": True, "run": run_json(run, full=False)}
    except TrainError as e:
        session.rollback()
        return {"trained": False, "train_error": str(e)}


@router.get("/data/info")
def data_info(_: UserDep, session: SessionDep):
    snap = load_snapshot(session)
    s = get_settings(session)
    n_tx = session.exec(select(func.count()).select_from(Transaction)).one()
    hist = snap.ref - snap.min_d if snap.has_sales else 0
    mode = "given" if snap.has_label else ("ahead" if hist - s["horizon"] >= MIN_HIST else "rules")
    return {**snap.info(), "transactions": n_tx, "label_mode": mode, "min_hist": MIN_HIST,
            "horizon": s["horizon"]}


@router.post("/imports/preview")
async def preview(_: AdminDep, file: UploadFile = File(...)):
    try:
        res = parse_csv(await _read(file))
    except CSVError as e:
        raise HTTPException(400, str(e))
    return {"file": file.filename, **res.summary()}


@router.post("/imports/commit")
async def commit(user: AdminDep, session: SessionDep, file: UploadFile = File(...), mode: str = Form("replace"),
                 train: bool = Form(True)):
    if mode not in ("replace", "append"):
        raise HTTPException(400, "mode must be replace or append.")
    try:
        res = parse_csv(await _read(file))
    except CSVError as e:
        raise HTTPException(400, str(e))
    out = import_parsed(session, res, replace=mode == "replace")
    result = {"file": file.filename, **out, "summary": res.summary()}
    if train:
        result.update(_train_after(session, user))
    return result


@router.post("/imports/sample")
def sample(user: AdminDep, session: SessionDep):
    out = load_sample(session)
    return {**out, **_train_after(session, user)}


@router.get("/imports/template")
def template(_: UserDep):
    return Response(TEMPLATE, media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="stocksense-template.csv"'})


@router.get("/imports/sample.csv")
def sample_download(_: UserDep):
    return Response(sample_csv(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="stocksense-sample-transactions.csv"'})

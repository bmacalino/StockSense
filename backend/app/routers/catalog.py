"""Items and categories."""
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlmodel import select

from ..analysis import analyze, row_json
from ..deps import AdminDep, SessionDep, UserDep
from ..ml.days import from_day
from ..ml.features import FEATURE_BY_KEY
from ..models import Item

router = APIRouter(tags=["catalog"])


class ItemIn(BaseModel):
    sku: str = Field(min_length=1, max_length=60)
    name: str = Field(min_length=1, max_length=200)
    category: str = Field("", max_length=80)
    unit_cost: float | None = Field(None, ge=0)
    stock_on_hand: float | None = Field(None, ge=0)
    label: int | None = Field(None, ge=0, le=2)


class ItemPatch(BaseModel):
    sku: str | None = Field(None, min_length=1, max_length=60)
    name: str | None = Field(None, min_length=1, max_length=200)
    category: str | None = Field(None, max_length=80)
    unit_cost: float | None = Field(None, ge=0)
    stock_on_hand: float | None = Field(None, ge=0)
    label: int | None = Field(None, ge=0, le=2)
    active: bool | None = None


def item_json(i: Item) -> dict:
    return {"id": i.id, "sku": i.sku, "name": i.name, "category": i.category, "unit_cost": i.unit_cost,
            "stock_on_hand": i.stock_on_hand, "label": i.label, "active": i.active}


@router.get("/categories")
def categories(_: UserDep, session: SessionDep):
    return list(session.exec(select(Item.category).where(Item.category != "").distinct().order_by(Item.category)).all())


@router.get("/items")
def list_items(_: UserDep, session: SessionDep, q: str = "", include_inactive: bool = False,
               limit: int = Query(5000, ge=1, le=20000)):
    """Plain item list. The analysed view with predictions is /analysis/items."""
    stmt = select(Item)
    if not include_inactive:
        stmt = stmt.where(Item.active == True)  # noqa: E712
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Item.name.ilike(like), Item.sku.ilike(like), Item.category.ilike(like)))
    return [item_json(i) for i in session.exec(stmt.order_by(Item.name).limit(limit)).all()]


@router.post("/items", status_code=201)
def create_item(body: ItemIn, _: AdminDep, session: SessionDep):
    if session.exec(select(Item).where(Item.sku == body.sku.strip())).first():
        raise HTTPException(409, "An item with that SKU already exists.")
    it = Item(**{**body.model_dump(), "sku": body.sku.strip(), "name": body.name.strip(), "category": body.category.strip()})
    session.add(it)
    session.commit()
    session.refresh(it)
    return item_json(it)


@router.patch("/items/{item_id}")
def update_item(item_id: int, body: ItemPatch, _: AdminDep, session: SessionDep):
    it = session.get(Item, item_id)
    if not it:
        raise HTTPException(404, "Item not found.")
    data = body.model_dump(exclude_unset=True)
    if "sku" in data:
        data["sku"] = data["sku"].strip()
        if session.exec(select(Item).where(Item.sku == data["sku"], Item.id != item_id)).first():
            raise HTTPException(409, "An item with that SKU already exists.")
    for k, v in data.items():
        setattr(it, k, v.strip() if isinstance(v, str) else v)
    session.add(it)
    session.commit()
    session.refresh(it)
    return item_json(it)


@router.get("/items/{item_id}")
def item_detail(item_id: int, _: UserDep, session: SessionDep):
    it = session.get(Item, item_id)
    if not it:
        raise HTTPException(404, "Item not found.")
    a = analyze(session)
    row = next((r for r in a.rows if r["item"].id == item_id), None)
    out = {"item": item_json(it), "ref_day": from_day(a.snap.ref).isoformat(),
           "mode": a.run.mode if a.run else None, "horizon": a.run.horizon if a.run else None}
    if row:
        f = row["f"]
        feats = a.run.features if a.run else []
        out.update(analysis=row_json(row), win=f["win"],
                   features=[{"key": x["key"], "label": FEATURE_BY_KEY[x["key"]].label, "value": f[x["key"]]} for x in feats])
    return out

"""Database tables."""
from datetime import date as Date, datetime, timezone
from enum import Enum
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Role(str, Enum):
    admin = "admin"
    staff = "staff"


class User(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    email: str = Field(unique=True, index=True)
    password_hash: str
    role: Role = Role.staff
    active: bool = True
    created_at: datetime = Field(default_factory=utcnow)


class Item(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    sku: str = Field(unique=True, index=True)
    name: str
    category: str = ""
    unit_cost: float | None = None
    stock_on_hand: float | None = None
    label: int | None = None  # validated category: 0 fast, 1 slow, 2 obsolete
    active: bool = True
    created_at: datetime = Field(default_factory=utcnow)


class Transaction(SQLModel, table=True):
    """One item's sales on one day, from imported CSVs. The model learns from these."""
    id: int | None = Field(default=None, primary_key=True)
    item_id: int = Field(foreign_key="item.id", index=True, ondelete="CASCADE")
    date: Date = Field(index=True)
    quantity: float  # units sold
    created_at: datetime = Field(default_factory=utcnow)


class ModelRun(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    created_by: int | None = Field(default=None, foreign_key="user.id", ondelete="SET NULL")
    created_at: datetime = Field(default_factory=utcnow)
    params: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    mode: str = ""
    horizon: int = 90
    ref_day: Date | None = None
    cutoff_day: Date | None = None
    n_items: int = 0
    n_train: int = 0
    n_test: int = 0
    n_labeled: int = 0
    duration_ms: float = 0
    metrics: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    baselines: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    features: list[Any] = Field(default_factory=list, sa_column=Column(JSON))  # [{key,label,importance}]
    cv: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON))
    cv_status: str = ""  # "", "running", "done", "error"
    cv_progress: str = ""
    model_path: str = ""
    is_active: bool = False


class Prediction(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    run_id: int = Field(foreign_key="modelrun.id", index=True, ondelete="CASCADE")
    item_id: int = Field(foreign_key="item.id", index=True, ondelete="CASCADE")
    pred: int
    p_fast: float
    p_slow: float
    p_obs: float
    basis: str  # test, oob, forest, ahead
    split: str | None = None  # train, test or None
    label: int | None = None  # the label the run used (validated or rule)


class Setting(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: Any = Field(default=None, sa_column=Column(JSON))

"""Model and labeling settings, stored as one JSON row."""
from typing import Literal

from pydantic import BaseModel, Field
from sqlmodel import Session

from .models import Setting

KEY = "settings"


class AppSettings(BaseModel):
    # random forest
    trees: int = Field(100, ge=10, le=500)
    maxDepth: int = Field(10, ge=2, le=30)
    minLeaf: int = Field(2, ge=1, le=20)
    testShare: float = Field(0.2, ge=0.1, le=0.4)
    seed: int = Field(42, ge=0, le=2**31 - 1)
    # labeling rules, used when the data has no validated labels
    obsDays: int = Field(180, ge=30, le=1000)
    fastDays: int = Field(24, ge=1, le=90)
    horizon: Literal[30, 60, 90, 180] = 90


def get_settings(session: Session) -> dict:
    row = session.get(Setting, KEY)
    stored = row.value if row and isinstance(row.value, dict) else {}
    # ignore settings of features that no longer exist
    stored = {k: v for k, v in stored.items() if k in AppSettings.model_fields}
    try:
        return AppSettings(**stored).model_dump()
    except ValueError:
        return AppSettings().model_dump()


def save_settings(session: Session, changes: dict) -> dict:
    merged = AppSettings(**{**get_settings(session), **changes}).model_dump()
    row = session.get(Setting, KEY)
    if row:
        row.value = merged
    else:
        session.add(Setting(key=KEY, value=merged))
    session.commit()
    return merged

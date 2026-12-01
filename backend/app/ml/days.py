"""Dates are handled as whole days since 1970-01-01, as in the prototype."""
from datetime import date, timedelta

EPOCH = date(1970, 1, 1)


def to_day(d: date) -> int:
    return (d - EPOCH).days


def from_day(n: int) -> date:
    return EPOCH + timedelta(days=int(n))

"""Per-item features. A direct port of featurize() and ruleLabel() in stocksense.html."""
from dataclasses import dataclass
from math import sqrt

CLASSES = ["Fast-moving", "Slow-moving", "Obsolete"]
CLASS_KEYS = ["fast", "slow", "obs"]


@dataclass(frozen=True)
class FeatureDef:
    key: str
    label: str
    rule: bool = False   # used by the labeling rules, so left out when labels come from those rules
    stock: bool = False  # needs stock_on_hand, which only describes today


FEATURES: list[FeatureDef] = [
    FeatureDef("dsl", "Days since last sale", rule=True),
    FeatureDef("q30", "Units sold, last 30 days"),
    FeatureDef("q90", "Units sold, last 90 days"),
    FeatureDef("q180", "Units sold, last 180 days"),
    FeatureDef("q365", "Units sold, last 365 days"),
    FeatureDef("t90", "Sale days, last 90 days", rule=True),
    FeatureDef("t365", "Sale days, last 365 days"),
    FeatureDef("am12", "Active months of last 12"),
    FeatureDef("trend", "Trend, last 90 vs prior 90 days"),
    FeatureDef("cv", "Month-to-month variability"),
    FeatureDef("age", "Days since first sale"),
    FeatureDef("cover", "Days of stock cover", stock=True),
    FeatureDef("turn", "Annual stock turnover", stock=True),
]
FEATURE_BY_KEY = {f.key: f for f in FEATURES}


def featurize(sales: dict[int, float], stock: float | None, ref: int, min_d: int) -> dict:
    """sales maps day -> units sold (only days with sales). ref is the day the features describe."""
    dsl = first = None
    q30 = q90 = q180 = q365 = 0.0
    t90 = t365 = 0
    prior = sq90 = 0.0
    win = [0.0] * 18  # units per 30-day window, latest first
    for d, q in sales.items():
        a = ref - d
        if a < 0:
            continue
        if dsl is None or a < dsl:
            dsl = a
        if first is None or d < first:
            first = d
        if a < 30:
            q30 += q
        if a < 90:
            q90 += q
            t90 += 1
            sq90 += q * q
        elif a < 180:
            prior += q
        if a < 180:
            q180 += q
        if a < 365:
            q365 += q
            t365 += 1
        w = a // 30
        if w < 18:
            win[w] += q
    if dsl is None:
        dsl = ref - min_d + 1
    l12 = win[:12]
    mean = sum(l12) / 12
    sd = sqrt(sum((x - mean) ** 2 for x in l12) / 12)
    daily = q90 / 90
    if stock is None:
        cover = None
    elif daily > 0:
        cover = min(stock / daily, 999.0)
    else:
        cover = 0.0 if stock <= 0 else 999.0  # nothing in stock covers no days, whatever the sales
    return {
        "dsl": dsl, "q30": q30, "q90": q90, "q180": q180, "q365": q365, "t90": t90, "t365": t365,
        "am12": sum(1 for x in l12 if x > 0), "trend": (q90 + 1) / (prior + 1),
        "cv": sd / mean if mean > 0 else 0.0, "age": 0 if first is None else ref - first,
        "cover": cover, "turn": None if stock is None else q365 / max(stock, 1),
        "win": win,
        # daily demand spread over the last 90 days, zero days included (used for safety stock, not a model feature)
        "sd90": sqrt(max(0.0, sq90 / 90 - daily * daily)),
    }


def rule_label(f: dict, obs_days: float, fast_days: float) -> int:
    if f["dsl"] >= obs_days:
        return 2
    return 0 if f["t90"] >= fast_days else 1


def first_sale(sales: dict[int, float]) -> float:
    return min(sales) if sales else float("-inf")

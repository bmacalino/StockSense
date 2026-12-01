"""Training and evaluation. A port of run(), compare() and runCV() in stocksense.html, using scikit-learn.

Three ways to get labels:
  given - the data has validated labels. Features and labels both describe today.
  ahead - no labels, enough history. Features come from sales up to H days ago and the label is the
          rule category today, so the model learns to predict H days ahead without seeing the rule's inputs.
  rules - no labels, short history. Rule labels from the same sales, minus the two features the rules use.
"""
import math
import time
import warnings
from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold
from sklearn.tree import DecisionTreeClassifier

from .features import FEATURES, FeatureDef, featurize, first_sale, rule_label

MIN_HIST = 180  # days of history needed before the cutoff to learn from the past
MIN_EXAMPLES = 12


class TrainError(Exception):
    pass


@dataclass
class ItemInput:
    item_id: int
    sales: dict[int, float]  # day -> units sold
    stock: float | None
    label: int | None  # validated label, if any


@dataclass
class Prepared:
    mode: str
    horizon: int
    ref: int
    cutoff: int
    min_d: int
    feats: list[FeatureDef]
    rows: list[dict]  # one per item: item_id, f, x, label
    ex: list[dict]    # training examples: row, f, x, label


@dataclass
class TrainOutput:
    model: RandomForestClassifier
    predictions: list[dict]
    metrics: dict
    baselines: dict
    importance: list[float]
    n_train: int
    n_test: int
    n_lab: int
    duration_ms: float
    params: dict = field(default_factory=dict)


def prepare(items: list[ItemInput], min_d: int, ref: int, s: dict) -> Prepared:
    h = int(s["horizon"])
    has_label = any(i.label is not None for i in items)
    has_stock = any(i.stock is not None for i in items)
    mode = "given" if has_label else ("ahead" if ref - h - min_d >= MIN_HIST else "rules")
    feats = [f for f in FEATURES
             if ((has_stock and mode != "ahead") if f.stock else not (mode == "rules" and f.rule))]
    keys = [f.key for f in feats]

    def vec(f: dict) -> list[float]:
        return [float(f[k]) if f[k] is not None else 0.0 for k in keys]

    rows = []
    for it in items:
        f = featurize(it.sales, it.stock, ref, min_d)
        lab = it.label if mode == "given" else rule_label(f, s["obsDays"], s["fastDays"])
        rows.append({"item_id": it.item_id, "f": f, "x": vec(f), "label": lab})
    cutoff = ref - h if mode == "ahead" else ref
    if mode == "ahead":
        ex = []
        for i, (it, r) in enumerate(zip(items, rows)):
            if first_sale(it.sales) <= cutoff:
                f = featurize(it.sales, it.stock, cutoff, min_d)
                ex.append({"row": i, "f": f, "x": vec(f), "label": r["label"]})
    else:
        ex = [{"row": i, "f": r["f"], "x": r["x"], "label": r["label"]} for i, r in enumerate(rows) if r["label"] is not None]
    return Prepared(mode, h, ref, cutoff, min_d, feats, rows, ex)


def check_trainable(p: Prepared) -> None:
    if len(p.ex) < MIN_EXAMPLES:
        raise TrainError(f"Only {len(p.ex)} labeled items. The model needs at least {MIN_EXAMPLES} to train and test.")
    if len({e["label"] for e in p.ex}) < 2:
        raise TrainError("All labeled items fall in one category, so there is nothing to tell apart. "
                         "Adjust the labeling rules or add labels.")


def stratified_split(labels: list[int], share: float, seed: int) -> list[str]:
    """Per category, a shuffled share goes to the test set (at least one item when the category has two or more)."""
    rng = np.random.default_rng(seed + 1)
    split = ["train"] * len(labels)
    for k in (0, 1, 2):
        idx = [i for i, lab in enumerate(labels) if lab == k]
        rng.shuffle(idx)
        nt = max(1, math.floor(len(idx) * share + 0.5)) if len(idx) >= 2 else 0
        for i in idx[:nt]:
            split[i] = "test"
    return split


def forest(o: dict) -> RandomForestClassifier:
    return RandomForestClassifier(
        n_estimators=int(o["trees"]), max_depth=int(o["maxDepth"]), min_samples_leaf=int(o["minLeaf"]),
        max_features="sqrt", bootstrap=True, oob_score=True, random_state=int(o["seed"]), n_jobs=-1)


def proba3(model, x: np.ndarray) -> np.ndarray:
    """Class probabilities for all three categories, even if a category was missing from training."""
    out = np.zeros((len(x), 3))
    out[:, model.classes_.astype(int)] = model.predict_proba(x)
    return out


def evaluate(yt: list[int], yp: list[int]) -> dict:
    cm = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    for t, p in zip(yt, yp):
        cm[int(t)][int(p)] += 1
    per = []
    for k in range(3):
        tp = cm[k][k]
        fp = cm[0][k] + cm[1][k] + cm[2][k] - tp
        fn = sum(cm[k]) - tp
        pr = tp / (tp + fp) if tp + fp else 0.0
        rc = tp / (tp + fn) if tp + fn else 0.0
        per.append({"pr": pr, "rc": rc, "f1": 2 * pr * rc / (pr + rc) if pr + rc else 0.0, "support": tp + fn})
    present = [p for p in per if p["support"] > 0] or [{"pr": 0, "rc": 0, "f1": 0}]
    avg = lambda key: sum(p[key] for p in present) / len(present)
    n = len(yt)
    return {"cm": cm, "per": per, "acc": sum(1 for t, p in zip(yt, yp) if t == p) / n if n else None,
            "mp": avg("pr"), "mr": avg("rc"), "mf": avg("f1"), "n": n}


def compare(train: list[dict], test: list[dict], o: dict, mode: str, s: dict, model=None) -> tuple:
    """Score the forest and three simpler methods on the same test items."""
    x = np.array([e["x"] for e in train])
    y = np.array([e["label"] for e in train])
    xt = np.array([e["x"] for e in test])
    yt = [e["label"] for e in test]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        if model is None:
            model = forest(o).fit(x, y)
        tree = DecisionTreeClassifier(max_depth=int(o["maxDepth"]), min_samples_leaf=int(o["minLeaf"]),
                                      random_state=int(o["seed"])).fit(x, y)
    maj = int(np.argmax(np.bincount(y, minlength=3)))
    res = {
        "rf": evaluate(yt, proba3(model, xt).argmax(axis=1).tolist()),
        "dt": evaluate(yt, tree.predict(xt).astype(int).tolist()),
        # in ahead mode the rules applied H days ago mean "the category stays the same"
        "rl": None if mode == "rules" else evaluate(yt, [rule_label(e["f"], s["obsDays"], s["fastDays"]) for e in test]),
        "mj": evaluate(yt, [maj] * len(yt)),
    }
    return model, maj, res


def model_params(s: dict) -> dict:
    return {k: s[k] for k in ("trees", "maxDepth", "minLeaf", "testShare", "seed", "obsDays", "fastDays", "horizon")}


def train(p: Prepared, s: dict) -> TrainOutput:
    t0 = time.perf_counter()
    check_trainable(p)
    split = stratified_split([e["label"] for e in p.ex], float(s["testShare"]), int(s["seed"]))
    tr = [e for e, sp in zip(p.ex, split) if sp == "train"]
    te = [e for e, sp in zip(p.ex, split) if sp == "test"]
    x = np.array([e["x"] for e in tr])
    y = np.array([e["label"] for e in tr])
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # small data: some items get no out-of-bag vote
        model = forest(s).fit(x, y)
    oob_p = np.zeros((len(tr), 3))
    oob_p[:, model.classes_.astype(int)] = model.oob_decision_function_
    proba = proba3(model, np.array([r["x"] for r in p.rows]))
    basis = ["ahead" if p.mode == "ahead" else "forest"] * len(p.rows)
    row_split: list[str | None] = [None] * len(p.rows)
    oob_i = 0
    for e, sp in zip(p.ex, split):
        i = e["row"]
        row_split[i] = sp
    for e in tr:
        i = e["row"]
        # a training item would be judged by trees that memorised it, so use only the trees that never saw it
        if p.mode != "ahead" and not np.isnan(oob_p[oob_i]).any() and oob_p[oob_i].sum() > 0:
            proba[i] = oob_p[oob_i]
            basis[i] = "oob"
        oob_i += 1
    if p.mode != "ahead":
        for e in te:
            basis[e["row"]] = "test"
    preds = []
    for i, r in enumerate(p.rows):
        pr = proba[i]
        preds.append({"item_id": r["item_id"], "pred": int(pr.argmax()), "proba": [float(v) for v in pr],
                      "basis": basis[i], "split": row_split[i], "label": r["label"]})
    _, maj, base = compare(tr, te, s, p.mode, s, model=model)
    ev = base["rf"]
    oob_score = float(model.oob_score_) if hasattr(model, "oob_score_") else None
    metrics = dict(ev, oob=oob_score)
    return TrainOutput(model=model, predictions=preds, metrics=metrics, baselines=dict(base, maj=maj),
                       importance=[float(v) for v in model.feature_importances_], n_train=len(tr), n_test=len(te),
                       n_lab=len(p.ex), duration_ms=(time.perf_counter() - t0) * 1000, params=model_params(s))


def cross_validate(p: Prepared, s: dict, k: int, progress: Callable[[int, int], None] | None = None) -> dict:
    """Stratified k-fold: every labeled item is tested exactly once."""
    check_trainable(p)
    y = np.array([e["label"] for e in p.ex])
    counts = np.bincount(y, minlength=3)
    if k > len(p.ex) or all(c < k for c in counts if c > 0):
        raise TrainError(f"Not enough items in each category for {k}-fold cross-validation.")
    skf = StratifiedKFold(n_splits=k, shuffle=True, random_state=int(s["seed"]) + 7)
    res = []
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # a category smaller than k just leaves some folds without it
        folds = list(skf.split(np.zeros(len(y)), y))
    for f, (tr_i, te_i) in enumerate(folds):
        if progress:
            progress(f + 1, k)
        tr = [p.ex[i] for i in tr_i]
        te = [p.ex[i] for i in te_i]
        if not te or len({e["label"] for e in tr}) < 2:
            continue
        _, _, r = compare(tr, te, dict(s, seed=int(s["seed"]) + f), p.mode, s)
        res.append(r)
    summary = {}
    for m in ("rf", "dt", "rl", "mj"):
        if not res or res[0][m] is None:
            continue

        def stat(key: str) -> dict:
            v = np.array([r[m][key] for r in res], dtype=float)
            return {"mu": float(v.mean()), "sd": float(v.std(ddof=1)) if len(v) > 1 else 0.0}

        summary[m] = {"acc": stat("acc"), "f1": stat("mf")}
    return {"k": k, "folds": len(res), "sum": summary}

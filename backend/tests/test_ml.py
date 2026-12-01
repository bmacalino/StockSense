import pytest

from app.ml.pipeline import TrainError, cross_validate, prepare, train

from .conftest import DEFAULTS, to_inputs


def _bounds(res):
    return res.min_day, res.max_day


def test_given_labels(sample_parsed):
    lo, hi = _bounds(sample_parsed)
    p = prepare(to_inputs(sample_parsed), lo, hi, DEFAULTS)
    assert p.mode == "given"
    assert len(p.feats) == 13  # stock features included
    out = train(p, DEFAULTS)
    assert out.n_train + out.n_test == 152
    assert 0.85 <= out.metrics["acc"] <= 1.0
    assert out.metrics["oob"] > 0.85
    assert out.baselines["mj"]["acc"] < 0.5
    assert len(out.predictions) == 152
    bases = {p["basis"] for p in out.predictions}
    assert bases == {"oob", "test"}
    assert abs(sum(out.importance) - 1) < 1e-9


def test_no_labels_long_history_predicts_ahead(sample_parsed):
    lo, hi = _bounds(sample_parsed)
    p = prepare(to_inputs(sample_parsed, drop_labels=True), lo, hi, DEFAULTS)
    assert p.mode == "ahead" and p.cutoff == hi - 90
    assert not any(f.stock for f in p.feats)  # stock only describes today
    out = train(p, DEFAULTS)
    assert 0.75 <= out.metrics["acc"] <= 1.0
    assert out.baselines["rl"] is not None  # "category stays the same"
    assert {p["basis"] for p in out.predictions} == {"ahead"}


def test_no_labels_short_history_uses_rules(sample_parsed):
    lo, hi = _bounds(sample_parsed)
    since = hi - 200
    p = prepare(to_inputs(sample_parsed, drop_labels=True, since_day=since), since, hi, DEFAULTS)
    assert p.mode == "rules"
    assert not any(f.rule for f in p.feats)
    out = train(p, DEFAULTS)
    assert out.baselines["rl"] is None  # the rules made the labels


def test_too_few_items():
    from app.ml.pipeline import ItemInput
    items = [ItemInput(i, {100: 1}, None, i % 2) for i in range(5)]
    with pytest.raises(TrainError, match="at least 12"):
        train(prepare(items, 0, 200, DEFAULTS), DEFAULTS)


def test_cross_validation(sample_parsed):
    lo, hi = _bounds(sample_parsed)
    p = prepare(to_inputs(sample_parsed), lo, hi, DEFAULTS)
    seen = []
    cv = cross_validate(p, dict(DEFAULTS, trees=25), 5, lambda f, k: seen.append(f))
    assert cv["folds"] == 5 and seen == [1, 2, 3, 4, 5]
    assert 0.8 <= cv["sum"]["rf"]["acc"]["mu"] <= 1.0
    assert set(cv["sum"]) == {"rf", "dt", "rl", "mj"}

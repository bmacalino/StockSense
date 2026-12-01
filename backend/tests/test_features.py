from app.ml.features import featurize, rule_label


def test_featurize_counts_windows_by_age():
    ref = 1000
    # sold 2 units 5 days ago, 3 units 40 days ago, 4 units 100 days ago, 1 unit 400 days ago
    sales = {ref - 5: 2, ref - 40: 3, ref - 100: 4, ref - 400: 1}
    f = featurize(sales, stock=10, ref=ref, min_d=ref - 500)
    assert f["dsl"] == 5
    assert (f["q30"], f["q90"], f["q180"], f["q365"]) == (2, 5, 9, 9)
    assert (f["t90"], f["t365"]) == (2, 3)
    assert f["age"] == 400
    assert f["trend"] == (5 + 1) / (4 + 1)
    assert f["win"][0] == 2 and f["win"][1] == 3 and f["win"][3] == 4 and f["win"][13] == 1
    assert f["am12"] == 3
    assert f["cover"] == 10 / (5 / 90)
    assert f["turn"] == 9 / 10


def test_future_sales_are_ignored():
    f = featurize({110: 5, 90: 1}, stock=None, ref=100, min_d=0)
    assert f["q30"] == 1 and f["dsl"] == 10 and f["cover"] is None and f["turn"] is None


def test_never_sold_item_gets_full_history_as_days_since_sale():
    f = featurize({}, stock=5, ref=300, min_d=100)
    assert f["dsl"] == 201 and f["age"] == 0 and f["cv"] == 0


def test_cover_is_zero_when_out_of_stock_and_not_selling():
    assert featurize({}, stock=0, ref=300, min_d=100)["cover"] == 0
    assert featurize({}, stock=4, ref=300, min_d=100)["cover"] == 999


def test_rule_label():
    assert rule_label({"dsl": 200, "t90": 50}, 180, 24) == 2
    assert rule_label({"dsl": 3, "t90": 24}, 180, 24) == 0
    assert rule_label({"dsl": 3, "t90": 23}, 180, 24) == 1

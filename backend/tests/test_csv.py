from datetime import date

import pytest

from app.csv_import import CSVError, parse_csv, parse_num
from app.ml.days import to_day


def test_month_first_dates_default():
    r = parse_csv("date,sku,qty\n10/05/2026,A,2\n10/06/2026,A,1\n")
    assert r.items["A"].sales == {to_day(date(2026, 10, 5)): 2, to_day(date(2026, 10, 6)): 1}
    assert r.date_order == "month first"


def test_day_first_dates_are_detected():
    r = parse_csv("date,sku,qty\n05/10/2026,A,2\n25/10/2026,A,1\n")
    assert set(r.items["A"].sales) == {to_day(date(2026, 10, 5)), to_day(date(2026, 10, 25))}
    assert r.date_order == "day first"


def test_impossible_dates_are_errors_not_rollovers():
    r = parse_csv("date,sku,qty\n2026-02-31,A,2\n2026-13-01,A,2\n2026-03-01,A,1\n")
    assert r.skipped == 2
    assert "not a real date" in r.errors[0]["message"]
    assert list(r.items["A"].sales) == [to_day(date(2026, 3, 1))]


def test_text_dates_and_times():
    r = parse_csv("date,sku,qty\n\"Oct 5, 2026\",A,1\n2026-10-06 13:45,A,1\n")
    assert len(r.items["A"].sales) == 2


def test_peso_numbers_and_quoted_commas():
    r = parse_csv('date,item_id,item_name,quantity,unit_cost\n2026-10-01,A,"Chips, Brand B",2,"₱1,250.00"\n')
    assert r.items["A"].name == "Chips, Brand B"
    assert r.items["A"].cost == 1250
    assert parse_num("PHP 45") == 45 and parse_num("") is None and parse_num("abc") is None


def test_non_sale_rows_update_stock_but_are_not_sales():
    text = ("date,sku,qty,type,stock_on_hand,unit_cost\n"
            "2026-10-01,A,5,sale,20,10\n"
            "2026-10-02,A,30,delivery,50,12\n"
            "2026-10-03,A,1,adjustment,49,\n")
    r = parse_csv(text)
    it = r.items["A"]
    assert it.stock == 49 and it.cost == 12
    assert it.sales == {to_day(date(2026, 10, 1)): 5}
    assert (r.sale_rows, r.other_rows) == (1, 2)


def test_labels_are_normalised():
    r = parse_csv("date,sku,qty,label\n2026-10-01,A,1,Fast-moving\n2026-10-01,B,1,slow\n2026-10-01,C,0,Non-moving\n")
    assert [r.items[k].label for k in "ABC"] == [0, 1, 2]
    assert r.items["C"].sales == {}


def test_missing_columns():
    with pytest.raises(CSVError, match="date, quantity"):
        parse_csv("foo,bar\n1,2\n")


def test_sample_round_trip(sample_parsed):
    assert len(sample_parsed.items) == 152
    assert sample_parsed.sale_rows == 21798
    assert sample_parsed.skipped == 0

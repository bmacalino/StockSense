"""Sample transactions for a neighborhood store. A port of sampleData() in stocksense.html.

The random number generator is the same mulberry32, so with the default dates the rows match the
prototype's sample data exactly (minus its supplier and lead time columns, which drew from a separate stream).
"""
import math
from datetime import date

from .ml.days import from_day, to_day
from .ml.features import CLASSES

HEADER = ["date", "item_id", "item_name", "category", "quantity", "unit_cost", "stock_on_hand", "label"]

CAT = {
    "Beverages": [["Instant coffee 3-in-1", 9, 14], ["Bottled water 500ml", 12, 18], ["Cola 1.5L", 68, 80], ["Orange juice drink 1L", 55, 70], ["Powdered milk 150g", 62, 80], ["Iced tea 1L", 30, 45], ["Energy drink 250ml", 28, 40], ["Chocolate drink sachet", 8, 12]],
    "Snacks": [["Potato chips 60g", 32, 45], ["Cream crackers", 48, 60], ["Roasted peanuts 100g", 22, 30], ["Chocolate wafer", 9, 14], ["Corn snack 70g", 18, 26], ["Assorted biscuits", 40, 55], ["Instant noodles chicken", 11, 15], ["Instant noodles beef", 11, 15]],
    "Household": [["Dishwashing liquid 250ml", 38, 50], ["Laundry powder 1kg", 95, 120], ["Fabric softener sachet", 8, 12], ["Bleach 1L", 42, 55], ["Trash bags 10s", 35, 48], ["Insect spray 600ml", 180, 230], ["Emergency candles", 25, 35], ["Matches 10 boxes", 18, 24]],
    "Personal care": [["Shampoo sachet", 6, 9], ["Bath soap 135g", 38, 48], ["Toothpaste 150g", 95, 120], ["Toothbrush", 25, 40], ["Deodorant 50ml", 110, 150], ["Baby powder 100g", 55, 70], ["Sanitary napkins 8s", 38, 50], ["Hand lotion 200ml", 150, 190]],
    "Hardware": [["AA batteries 4s", 95, 140], ["LED bulb 9W", 85, 120], ["Extension cord 3m", 220, 320], ["Duct tape", 60, 85], ["PVC pipe 1/2 in", 75, 110], ["Common nails 1 in (kg)", 80, 105], ["Paint brush 2 in", 45, 65], ["Padlock 40mm", 160, 240]],
    "School supplies": [["Notebook 80 leaves", 28, 38], ["Ballpen black", 8, 12], ["Pencil No. 2", 6, 9], ["Bond paper ream", 230, 280], ["Crayons 16 colors", 45, 60], ["Glue stick", 25, 35], ["Scissors", 40, 60], ["Long folder", 6, 9]],
}
OLD = [["Prepaid load card ₱300", "Personal care", 270], ["Wall calendar 2025", "School supplies", 60], ["Christmas lights 100L", "Household", 180], ["Halloween mask", "School supplies", 70], ["USB flash drive 4GB", "Hardware", 160], ["Feature phone charger", "Hardware", 120], ["Back-to-school bundle 2025", "School supplies", 320], ["Mosquito coil, old packaging", "Household", 30]]

M32 = 0xFFFFFFFF


def mulberry32(seed: int):
    """Same output as the JavaScript mulberry32 in the prototype."""
    state = seed & M32

    def imul(a: int, b: int) -> int:
        return (a * b) & M32

    def rnd() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & M32
        a = state
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return rnd


def js_round(x: float) -> int:
    return math.floor(x + 0.5)


def sample_rows(seed: int = 7, end: date = date(2026, 10, 31), days: int = 549) -> list[list]:
    """Rows in HEADER order. The default span (May 1 2025 to Oct 31 2026) matches the prototype."""
    rng = mulberry32(seed)
    end_d = to_day(end)
    start = end_d - days + 1
    items = []
    sku = 1001
    for cat, lst in CAT.items():
        for base, lo, hi in lst:
            for v in ["", "Brand B", "Value pack"]:
                r = rng()
                cost = js_round((lo + (hi - lo) * rng()) * (2.6 if v == "Value pack" else 1))
                items.append({"id": f"SKU-{sku}", "name": f"{base}, {v}" if v else base, "cat": cat, "cost": cost,
                              "cls": 0 if r < 0.4 else 1 if r < 0.76 else 2})
                sku += 1
    for name, cat, cost in OLD:
        items.append({"id": f"SKU-{sku}", "name": name, "cat": cat, "cost": cost, "cls": 2})
        sku += 1
    rows = []
    for it in items:
        stop_ago, resid = -1, 0.0
        if it["cls"] == 0:
            p = 0.14 + 0.12 * rng() if rng() < 0.12 else 0.3 + 0.55 * rng()
            mean = 1.5 + 8 * rng()
        elif it["cls"] == 1:
            p = 0.09 + 0.09 * rng() if rng() < 0.15 else 0.012 + 0.07 * rng()
            mean = 1 + 1.6 * rng()
        else:
            p = 0.03 + 0.4 * rng()
            mean = 1 + 4 * rng()
            stop_ago = js_round(150 + 330 * rng())
            resid = 0.004 if rng() < 0.3 else 0.0
        daily = p * (mean + 1)
        if it["cls"] == 0:
            stock = js_round(daily * (2 + 48 * rng()))
        elif it["cls"] == 1:
            stock = js_round(5 + 60 * rng())
        else:
            stock = js_round(3 + 120 * rng())
        lab = it["cls"]
        if rng() < 0.05:
            lab = (0 if rng() < 0.5 else 2) if lab == 1 else 1
        sales = []
        for d in range(start, end_d + 1):
            ago = end_d - d
            mo = from_day(d).month - 1
            pp = resid if stop_ago >= 0 and ago < stop_ago else p
            if it["cat"] == "School supplies" and mo in (4, 5):
                pp = min(0.95, pp * 2.4)
            if it["cat"] == "Household" and mo == 11:
                pp = min(0.95, pp * 1.6)
            if rng() < pp:
                sales.append((d, 1 + math.floor(-math.log(1 - rng()) * mean)))
        if not sales:
            sales.append((start, 0))
        for d, q in sales:
            rows.append([from_day(d).isoformat(), it["id"], it["name"], it["cat"], q, it["cost"], stock, CLASSES[lab]])
    rows.sort(key=lambda r: r[0])
    return rows

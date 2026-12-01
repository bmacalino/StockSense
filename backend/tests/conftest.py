import os
import tempfile

# Point the app at a throwaway data folder before anything imports app.config.
os.environ["STOCKSENSE_DATA_DIR"] = tempfile.mkdtemp(prefix="stocksense-test-")
os.environ.pop("STOCKSENSE_DATABASE_URL", None)

import pytest  # noqa: E402

from app.analysis import Snapshot  # noqa: E402,F401
from app.csv_import import parse_csv  # noqa: E402
from app.ml.pipeline import ItemInput  # noqa: E402
from app.services import sample_csv  # noqa: E402

DEFAULTS = {"trees": 100, "maxDepth": 10, "minLeaf": 2, "testShare": 0.2, "seed": 42, "obsDays": 180, "fastDays": 24,
            "horizon": 90}


@pytest.fixture(scope="session")
def sample_parsed():
    return parse_csv(sample_csv())


def to_inputs(res, drop_labels=False, since_day=None):
    out = []
    for n, it in enumerate(res.items.values()):
        sales = {d: q for d, q in it.sales.items() if since_day is None or d >= since_day}
        out.append(ItemInput(n, sales, it.stock, None if drop_labels else it.label))
    return out

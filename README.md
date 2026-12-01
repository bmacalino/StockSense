# StockSense

Random forest classification of inventory movement (fast-moving, slow-moving, obsolete).

Pages: **Overview** and **Items** for everyone; **Model**, **Data** and **Users** for admins.
BSIT 4ADA · Adarme, Espiritu, Macalino, Raymundo

| Folder | What it is |
|---|---|
| `backend/` | FastAPI + scikit-learn + SQLite. Login, CSV import, training and evaluation. |
| `frontend/` | Next.js 16 + shadcn/ui (Base UI) + Animate UI + Cult UI. |
| `stocksense.html` | The original single-file prototype, kept as the reference for the formulas. |

## Requirements

- Python 3.13 and [uv](https://docs.astral.sh/uv/)
- Node.js 22.12 or later

## First run

```powershell
# 1. backend (terminal 1)
cd backend
uv sync
uv run fastapi dev app/main.py          # API on http://127.0.0.1:8000, docs at /docs

# 2. frontend (terminal 2)
cd frontend
npm install
npm run dev                              # app on http://localhost:3000
```

Open http://localhost:3000. With no accounts yet, the login page offers **Set up your store**: create the first admin
account, then go to **Data** and either import a CSV or click **Load sample store** (152 items, 18 months of sales).
A model is trained automatically after loading.

Accounts can also be made from the command line (handy before a demo):

```powershell
cd backend
uv run python -m scripts.seed --email owner@store.ph --name "Store owner" --sample   # admin + sample data
uv run python -m scripts.seed --email cashier@store.ph --name "Cashier" --role staff  # a staff account
```

The password is asked for unless `--password` is given.

## Roles

- **Staff**: see the Overview and every item's classification.
- **Admin**: everything staff can do, plus edit items, Model (train, compare runs, cross-validate), Data (import) and Users.

Sales history comes in through CSV import (Data page).

## Tests

```powershell
cd backend
uv run pytest            # 31 tests: features, CSV parsing, all three label modes, the HTTP API and roles
cd ../frontend
npm run lint; npm run build
```

## Where things are kept

- Database, saved models and the session key: `backend/data/` (delete the folder to start over).
  Set `STOCKSENSE_DATA_DIR` to keep them elsewhere, or `STOCKSENSE_DATABASE_URL` for PostgreSQL.
- The frontend forwards `/api/*` to the backend (`frontend/next.config.ts`). Set `STOCKSENSE_API_URL` if the backend
  isn't on `http://127.0.0.1:8000`.
- Database schema changes go through Alembic (`backend/migrations/`); they're applied automatically when the API starts.
  After changing `backend/app/models.py`: `uv run alembic revision --autogenerate -m "what changed"`.

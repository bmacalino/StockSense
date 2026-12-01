"""StockSense API. Run with:  uv run fastapi dev app/main.py"""
from contextlib import asynccontextmanager

from alembic import command
from alembic.config import Config
from fastapi import FastAPI

from .config import BASE_DIR, DATABASE_URL
from .routers import auth, catalog, data, insights, model, settings, users


def migrate() -> None:
    """Bring the database up to the latest schema. Safe to run on every start."""
    cfg = Config(str(BASE_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BASE_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", DATABASE_URL)
    cfg.attributes["configure_logger"] = False
    command.upgrade(cfg, "head")


@asynccontextmanager
async def lifespan(_: FastAPI):
    migrate()
    yield


app = FastAPI(title="StockSense API", version="0.1.0", lifespan=lifespan)

for r in (auth, users, catalog, data, model, insights, settings):
    app.include_router(r.router, prefix="/api")

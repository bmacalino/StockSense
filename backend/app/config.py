"""App settings. Everything can be overridden with environment variables."""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("STOCKSENSE_DATA_DIR", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
MODEL_DIR = DATA_DIR / "models"
MODEL_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_URL = os.environ.get("STOCKSENSE_DATABASE_URL", f"sqlite:///{(DATA_DIR / 'stocksense.db').as_posix()}")


def _secret_key() -> str:
    """Use STOCKSENSE_SECRET_KEY, or a random key kept in data/.secret_key so logins survive restarts."""
    env = os.environ.get("STOCKSENSE_SECRET_KEY")
    if env:
        return env
    f = DATA_DIR / ".secret_key"
    if f.exists():
        return f.read_text().strip()
    key = secrets.token_urlsafe(48)
    f.write_text(key)
    return key


SECRET_KEY = _secret_key()
SESSION_COOKIE = "ss_session"
SESSION_DAYS = 7

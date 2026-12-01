"""Passwords (argon2) and signed session tokens kept in an httpOnly cookie."""
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Response
from pwdlib import PasswordHash

from .config import SECRET_KEY, SESSION_COOKIE, SESSION_DAYS

_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _hasher.verify(password, hashed)
    except Exception:
        return False


def make_token(user_id: int) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
    return jwt.encode({"sub": str(user_id), "exp": exp}, SECRET_KEY, algorithm="HS256")


def read_token(token: str | None) -> int | None:
    if not token:
        return None
    try:
        return int(jwt.decode(token, SECRET_KEY, algorithms=["HS256"])["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def set_session(response: Response, user_id: int) -> None:
    response.set_cookie(SESSION_COOKIE, make_token(user_id), max_age=SESSION_DAYS * 86400, httponly=True,
                        samesite="lax", secure=False, path="/")


def clear_session(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")

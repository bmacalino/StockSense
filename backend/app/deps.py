from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlmodel import Session

from .auth import read_token
from .config import SESSION_COOKIE
from .db import get_session
from .models import Role, User

SessionDep = Annotated[Session, Depends(get_session)]

# Any address with a name, an @ and a dotted domain. Local domains like owner@store.local are allowed.
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


def current_user(request: Request, session: SessionDep) -> User:
    uid = read_token(request.cookies.get(SESSION_COOKIE))
    user = session.get(User, uid) if uid is not None else None
    if not user or not user.active:
        raise HTTPException(401, "Please log in.")
    return user


UserDep = Annotated[User, Depends(current_user)]


def require_admin(user: UserDep) -> User:
    if user.role != Role.admin:
        raise HTTPException(403, "Only admins can do this.")
    return user


AdminDep = Annotated[User, Depends(require_admin)]


def user_json(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role.value, "active": u.active,
            "created_at": u.created_at.isoformat() if u.created_at else None}

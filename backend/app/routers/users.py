from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import select

from ..auth import hash_password
from ..deps import EMAIL_PATTERN, AdminDep, SessionDep, user_json
from ..models import Role, User

router = APIRouter(prefix="/users", tags=["users"])


class UserIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    role: Role = Role.staff


class UserPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    role: Role | None = None
    active: bool | None = None
    password: str | None = Field(None, min_length=8, max_length=128)


@router.get("")
def list_users(_: AdminDep, session: SessionDep):
    return [user_json(u) for u in session.exec(select(User).order_by(User.name)).all()]


@router.post("", status_code=201)
def create_user(body: UserIn, _: AdminDep, session: SessionDep):
    email = body.email.lower()
    if session.exec(select(User).where(User.email == email)).first():
        raise HTTPException(409, "Someone already uses that email.")
    u = User(name=body.name.strip(), email=email, password_hash=hash_password(body.password), role=body.role)
    session.add(u)
    session.commit()
    session.refresh(u)
    return user_json(u)


@router.patch("/{user_id}")
def update_user(user_id: int, body: UserPatch, admin: AdminDep, session: SessionDep):
    u = session.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found.")
    losing_admin = u.role == Role.admin and ((body.role and body.role != Role.admin) or body.active is False)
    if losing_admin:
        others = session.exec(select(User).where(User.role == Role.admin, User.active == True, User.id != u.id)).all()  # noqa: E712
        if not others:
            raise HTTPException(400, "This is the only active admin. Make someone else an admin first.")
    if u.id == admin.id and body.active is False:
        raise HTTPException(400, "You can’t turn off your own account.")
    if body.name is not None:
        u.name = body.name.strip()
    if body.role is not None:
        u.role = body.role
    if body.active is not None:
        u.active = body.active
    if body.password:
        u.password_hash = hash_password(body.password)
    session.add(u)
    session.commit()
    session.refresh(u)
    return user_json(u)

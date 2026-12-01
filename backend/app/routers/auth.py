from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlmodel import select

from ..auth import clear_session, hash_password, set_session, verify_password
from ..deps import EMAIL_PATTERN, SessionDep, UserDep, user_json
from ..models import Role, User

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=128)


class SetupIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=200)
    password: str = Field(min_length=8, max_length=128)


class PasswordIn(BaseModel):
    current: str
    new: str = Field(min_length=8, max_length=128)


@router.get("/status")
def status(session: SessionDep):
    """Whether any account exists yet; the login page offers first-time setup when none does."""
    return {"has_users": session.exec(select(func.count()).select_from(User)).one() > 0}


@router.post("/setup")
def setup(body: SetupIn, response: Response, session: SessionDep):
    if session.exec(select(func.count()).select_from(User)).one() > 0:
        raise HTTPException(409, "An account already exists. Log in instead.")
    u = User(name=body.name.strip(), email=body.email.lower(), password_hash=hash_password(body.password), role=Role.admin)
    session.add(u)
    session.commit()
    session.refresh(u)
    set_session(response, u.id)
    return user_json(u)


@router.post("/login")
def login(body: LoginIn, response: Response, session: SessionDep):
    u = session.exec(select(User).where(User.email == body.email.lower())).first()
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Wrong email or password.")
    if not u.active:
        raise HTTPException(403, "This account has been turned off. Ask an admin to turn it back on.")
    set_session(response, u.id)
    return user_json(u)


@router.post("/logout")
def logout(response: Response):
    clear_session(response)
    return {"ok": True}


@router.get("/me")
def me(user: UserDep):
    return user_json(user)


@router.post("/password")
def change_password(body: PasswordIn, user: UserDep, session: SessionDep):
    if not verify_password(body.current, user.password_hash):
        raise HTTPException(400, "Your current password is wrong.")
    user.password_hash = hash_password(body.new)
    session.add(user)
    session.commit()
    return {"ok": True}

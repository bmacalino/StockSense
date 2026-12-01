from fastapi import APIRouter, HTTPException
from pydantic import ValidationError

from ..deps import AdminDep, SessionDep, UserDep
from ..settings_store import get_settings, save_settings

router = APIRouter(prefix="/settings", tags=["settings"])


@router.get("")
def read(_: UserDep, session: SessionDep):
    return get_settings(session)


@router.put("")
def update(body: dict, _: AdminDep, session: SessionDep):
    try:
        return save_settings(session, body)
    except ValidationError as e:
        err = e.errors()[0]
        field = ".".join(str(x) for x in err.get("loc", ()))
        raise HTTPException(422, f"{field}: {err['msg']}" if field else err["msg"])

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.auth import CurrentUser, get_current_user

router = APIRouter(tags=["me"])


class MeOut(BaseModel):
    id: str
    email: str | None


@router.get("/me", response_model=MeOut)
def read_me(user: Annotated[CurrentUser, Depends(get_current_user)]) -> MeOut:
    """Returns who the token belongs to. Used to check the frontend-to-API sign-in path."""
    return MeOut(id=user.id, email=user.email)

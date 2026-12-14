"""The signed-in user: who the token belongs to, their profile and their teams."""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.errors import db_errors

router = APIRouter(tags=["me"])
User = Annotated[CurrentUser, Depends(get_current_user)]


class MeOut(BaseModel):
    id: str
    email: str | None


@router.get("/me", response_model=MeOut)
def read_me(user: User) -> MeOut:
    """Returns who the token belongs to. Used to check the frontend-to-API sign-in path."""
    return MeOut(id=user.id, email=user.email)


class Profile(BaseModel):
    name: str
    gender: Literal["men", "women"]
    experience: Literal["novice", "beginner", "intermediate", "advanced"]
    player_role: Literal["field", "goalie"]
    default_jersey: int | None = None
    dominant_hand: Literal["right", "left"] | None = None


class MyTeam(BaseModel):
    team_id: str
    name: str
    league: Literal["men", "women"]
    affiliation: Literal["school", "club"]
    logo_path: str | None
    role: Literal["admin", "member"]
    status: Literal["pending", "active"]
    jersey: int | None
    title: str | None
    home_place_id: str | None
    home_place_name: str | None


class MyProfileOut(BaseModel):
    """`profile` is null until the user finishes the profile step after the first sign-in."""

    id: str
    profile: Profile | None
    teams: list[MyTeam]


def _read(conn: Any, user: CurrentUser) -> MyProfileOut:
    profile = conn.execute(
        """select name, gender, experience, player_role, default_jersey, dominant_hand
           from profiles where id = auth.uid()"""
    ).fetchone()
    teams = conn.execute(
        """select m.team_id::text, t.name, t.league, t.affiliation, t.logo_path,
                  m.role, m.status, m.jersey, m.title,
                  t.home_place_id::text,
                  (select hp.name from places hp where hp.id = t.home_place_id) as home_place_name
           from team_members m join teams t on t.id = m.team_id
           where m.user_id = auth.uid()
           order by m.status, t.name"""
    ).fetchall()
    return MyProfileOut(
        id=user.id,
        profile=Profile(**profile) if profile else None,
        teams=[MyTeam(**t) for t in teams],
    )


@router.get("/me/profile", response_model=MyProfileOut)
def read_profile(user: User) -> MyProfileOut:
    with user_tx(user.claims) as conn:
        return _read(conn, user)


class ProfileIn(BaseModel):
    name: str = Field(pattern=r"^[가-힣]{2,10}$", description="한글 본명 2~10자")
    gender: Literal["men", "women"]
    experience: Literal["novice", "beginner", "intermediate", "advanced"]
    player_role: Literal["field", "goalie"] = "field"
    default_jersey: int | None = Field(default=None, ge=1, le=99)
    dominant_hand: Literal["right", "left"] | None = None


@router.put("/me/profile", response_model=MyProfileOut)
def save_profile(body: ProfileIn, user: User) -> MyProfileOut:
    """Creates the profile on first save and updates it afterwards."""
    with db_errors(), user_tx(user.claims) as conn:
        conn.execute(
            """insert into profiles (id, name, gender, experience, player_role,
                                     default_jersey, dominant_hand)
               values (auth.uid(), %(name)s, %(gender)s, %(experience)s, %(player_role)s,
                       %(default_jersey)s, %(dominant_hand)s)
               on conflict (id) do update set
                 name = excluded.name, gender = excluded.gender,
                 experience = excluded.experience, player_role = excluded.player_role,
                 default_jersey = excluded.default_jersey,
                 dominant_hand = excluded.dominant_hand""",
            body.model_dump(),
        )
        return _read(conn, user)

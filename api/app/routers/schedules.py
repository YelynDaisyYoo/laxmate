"""Schedules (training, friendly, match) and team RSVPs."""

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.errors import db_errors, not_found
from app.services.maplink import with_map_url

router = APIRouter(prefix="/schedules", tags=["schedules"])
User = Annotated[CurrentUser, Depends(get_current_user)]

SELECT = """
select s.id, s.team_id, t.name as team_name, s.user_id, s.type, s.title, s.start_at, s.end_at,
       s.memo, s.rsvp_deadline, s.session_id,
       (select ts.title from training_sessions ts where ts.id = s.session_id) as session_title,
       p.id as place_id, p.name as place_name, p.kakao_place_id,
       (s.user_id = auth.uid() or (s.team_id is not null and is_team_admin(s.team_id))) as can_edit,
       (select r.status from schedule_rsvps r where r.schedule_id = s.id and r.user_id = auth.uid())
         as my_rsvp,
       (select count(*) from schedule_rsvps r where r.schedule_id = s.id and r.status = 'going')
         as going_count,
       (select count(*) from schedule_rsvps r where r.schedule_id = s.id and r.status = 'maybe')
         as maybe_count,
       (select count(*) from schedule_rsvps r where r.schedule_id = s.id and r.status = 'not_going')
         as not_going_count,
       (select count(*) from team_members m where m.team_id = s.team_id and m.status = 'active')
         as member_count
from schedules s
left join places p on p.id = s.place_id
left join teams t on t.id = s.team_id
"""

Kind = Literal["training", "friendly", "match", "etc"]
Rsvp = Literal["going", "maybe", "not_going"]


class ScheduleOut(BaseModel):
    id: UUID
    team_id: UUID | None
    team_name: str | None
    user_id: UUID
    type: Kind
    title: str
    start_at: datetime
    end_at: datetime | None
    memo: str | None
    rsvp_deadline: datetime | None
    session_id: UUID | None
    # null when the linked session is one this user cannot see
    session_title: str | None = None
    place_id: UUID | None
    place_name: str | None  # the team's own label for the place
    kakao_place_id: str | None
    map_url: str | None = None
    can_edit: bool
    my_rsvp: Rsvp | None
    going_count: int
    maybe_count: int
    not_going_count: int
    member_count: int


class RsvpOut(BaseModel):
    schedule_id: UUID
    status: Rsvp
    responded_at: datetime


class RsvpRowOut(BaseModel):
    user_id: UUID
    display_name: str
    jersey: int | None
    status: Rsvp | None
    responded_at: datetime | None


class ScheduleIn(BaseModel):
    team_id: UUID | None = None
    type: Kind
    title: str = Field(min_length=1, max_length=60)
    start_at: datetime
    end_at: datetime | None = None
    place_id: UUID | None = None
    memo: str | None = Field(default=None, max_length=500)
    rsvp_deadline: datetime | None = None
    session_id: UUID | None = None

    @model_validator(mode="after")
    def _times(self) -> "ScheduleIn":
        if self.end_at and self.end_at < self.start_at:
            raise ValueError("끝나는 시각이 시작보다 빨라요")
        return self


class SchedulePatch(BaseModel):
    type: Kind | None = None
    title: str | None = Field(default=None, min_length=1, max_length=60)
    start_at: datetime | None = None
    end_at: datetime | None = None
    place_id: UUID | None = None
    memo: str | None = Field(default=None, max_length=500)
    rsvp_deadline: datetime | None = None
    session_id: UUID | None = None


class RsvpIn(BaseModel):
    status: Rsvp


@router.get("", response_model=list[ScheduleOut])
def list_schedules(
    user: User,
    start: Annotated[datetime, Query(alias="from")],
    end: Annotated[datetime, Query(alias="to")],
    team_id: UUID | None = None,
) -> list[dict[str, Any]]:
    """My own schedules plus my teams' (RLS decides), or one team's when team_id is given."""
    with user_tx(user.claims) as conn:
        where = "s.start_at >= %(start)s and s.start_at < %(end)s"
        if team_id:
            where += " and s.team_id = %(team)s"
        rows = conn.execute(
            f"{SELECT} where {where} order by s.start_at",
            {"start": start, "end": end, "team": team_id},
        ).fetchall()
    return [with_map_url(r) for r in rows]


def _one(conn: Any, schedule_id: UUID) -> dict[str, Any]:
    row = conn.execute(f"{SELECT} where s.id = %s", (schedule_id,)).fetchone()
    if row is None:
        raise not_found("일정")
    return with_map_url(row)


@router.get("/{schedule_id}", response_model=ScheduleOut)
def read_schedule(schedule_id: UUID, user: User) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        return _one(conn, schedule_id)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ScheduleOut)
def create_schedule(body: ScheduleIn, user: User) -> dict[str, Any]:
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            """insert into schedules (user_id, team_id, type, title, start_at, end_at, place_id,
                                      memo, rsvp_deadline, session_id)
               values (auth.uid(), %s, %s::schedule_type, %s, %s, %s, %s, %s, %s, %s)
               returning id""",
            (
                body.team_id,
                body.type,
                body.title,
                body.start_at,
                body.end_at,
                body.place_id,
                body.memo,
                body.rsvp_deadline,
                body.session_id,
            ),
        ).fetchone()
        return _one(conn, row["id"])


@router.patch("/{schedule_id}", response_model=ScheduleOut)
def update_schedule(schedule_id: UUID, body: SchedulePatch, user: User) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="바꿀 내용이 없어요")
    sets = ", ".join(
        f"{k} = %({k})s::schedule_type" if k == "type" else f"{k} = %({k})s" for k in changes
    )
    with db_errors(), user_tx(user.claims) as conn:
        done = conn.execute(
            f"update schedules set {sets}, updated_at = now() where id = %(id)s returning id",
            {**changes, "id": schedule_id},
        ).fetchone()
        if done is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="고칠 수 없는 일정이에요")
        return _one(conn, schedule_id)


@router.delete("/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_schedule(schedule_id: UUID, user: User) -> None:
    with db_errors(), user_tx(user.claims) as conn:
        sql = "delete from schedules where id = %s returning id"
        if conn.execute(sql, (schedule_id,)).fetchone() is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="지울 수 없는 일정이에요")


@router.put("/{schedule_id}/rsvp", response_model=RsvpOut)
def set_rsvp(schedule_id: UUID, body: RsvpIn, user: User) -> dict[str, Any]:
    """My answer for a team schedule. Refused after the deadline (the database checks it)."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            """insert into schedule_rsvps (schedule_id, user_id, status)
               values (%s, auth.uid(), %s::rsvp_status)
               on conflict (schedule_id, user_id)
               do update set status = excluded.status, responded_at = now()
               returning schedule_id, status, responded_at""",
            (schedule_id, body.status),
        ).fetchone()
        return row


@router.get("/{schedule_id}/rsvps", response_model=list[RsvpRowOut])
def list_rsvps(schedule_id: UUID, user: User) -> list[dict[str, Any]]:
    """Every active member with their answer (or none yet), named "본명 #등번호"."""
    with user_tx(user.claims) as conn:
        return conn.execute(
            """select r.user_id, r.display_name, r.jersey, x.status, x.responded_at
               from schedules s
               join team_roster r on r.team_id = s.team_id and r.status = 'active'
               left join schedule_rsvps x on x.schedule_id = s.id and x.user_id = r.user_id
               where s.id = %s
               order by x.status nulls last, r.jersey nulls last, r.name""",
            (schedule_id,),
        ).fetchall()

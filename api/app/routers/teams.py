"""Teams, members and invites. The rules live in the database (0004): this router only
passes the signed-in user's requests through and returns the rows they may see."""

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.errors import db_errors, not_found

router = APIRouter(tags=["teams"])
User = Annotated[CurrentUser, Depends(get_current_user)]

TEAM_COLS = """t.id, t.name, t.league, t.affiliation, t.description, t.region, t.logo_path,
  t.home_place_id, (select hp.name from places hp where hp.id = t.home_place_id) as home_place_name,
  t.requires_approval, t.created_at, t.updated_at"""


class TeamIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    league: Literal["men", "women"]
    affiliation: Literal["school", "club"]
    description: str | None = Field(default=None, max_length=80)
    region: str | None = Field(default=None, max_length=20)
    requires_approval: bool = False
    jersey: int | None = Field(default=None, ge=1, le=99)


class TeamPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    league: Literal["men", "women"] | None = None
    affiliation: Literal["school", "club"] | None = None
    description: str | None = Field(default=None, max_length=80)
    region: str | None = Field(default=None, max_length=20)
    requires_approval: bool | None = None
    home_place_id: UUID | None = None
    logo_path: str | None = Field(default=None, max_length=120)


# ── Response shapes (also the frontend's generated types) ──
League = Literal["men", "women"]
Affiliation = Literal["school", "club"]


class InviteOut(BaseModel):
    code: str
    token: str
    expires_at: datetime
    max_uses: int
    used_count: int
    requires_approval: bool


class TeamOut(BaseModel):
    id: UUID
    name: str
    league: League | None  # v1 teams may not have it yet
    affiliation: Affiliation | None
    description: str | None
    region: str | None
    logo_path: str | None
    home_place_id: UUID | None
    home_place_name: str | None
    requires_approval: bool
    created_at: datetime
    updated_at: datetime
    my_role: Literal["admin", "member"] | None
    my_status: Literal["pending", "active"] | None
    my_jersey: int | None
    member_count: int
    pending_count: int


class CreatedTeamOut(TeamOut):
    invite: InviteOut | None


class MemberOut(BaseModel):
    user_id: UUID
    name: str
    jersey: int | None
    display_name: str
    role: Literal["admin", "member"]
    status: Literal["pending", "active"]
    title: str | None
    player_role: Literal["field", "goalie"]
    dominant_hand: Literal["right", "left"] | None
    experience: Literal["novice", "beginner", "intermediate", "advanced"]
    joined_at: datetime


class MemberChangeOut(BaseModel):
    team_id: UUID
    user_id: UUID
    role: Literal["admin", "member"]
    status: Literal["pending", "active"]
    jersey: int | None
    title: str | None


class PreviewOut(BaseModel):
    team_id: UUID
    team_name: str
    league: League | None
    affiliation: Affiliation | None
    region: str | None
    description: str | None
    logo_path: str | None
    member_count: int
    requires_approval: bool
    expires_at: datetime
    inviter_name: str | None
    inviter_jersey: int | None
    inviter_display_name: str | None = None


class JoinOut(BaseModel):
    team_id: UUID
    user_id: UUID
    role: Literal["admin", "member"]
    status: Literal["pending", "active"]
    jersey: int | None


class MemberPatch(BaseModel):
    role: Literal["admin", "member"] | None = None
    status: Literal["active"] | None = None  # 승인. 대기로 되돌리는 일은 없음
    jersey: int | None = Field(default=None, ge=1, le=99)
    title: str | None = Field(default=None, max_length=10)


class CodeIn(BaseModel):
    code: str = Field(min_length=4, max_length=40)
    jersey: int | None = Field(default=None, ge=1, le=99)


def _team(conn: Any, team_id: UUID) -> dict[str, Any]:
    row = conn.execute(
        f"""select {TEAM_COLS},
              m.role as my_role, m.status as my_status, m.jersey as my_jersey,
              (select count(*) from team_members x where x.team_id = t.id and x.status = 'active')
                as member_count,
              (select count(*) from team_members x where x.team_id = t.id and x.status = 'pending')
                as pending_count
            from teams t
            left join team_members m on m.team_id = t.id and m.user_id = auth.uid()
            where t.id = %s""",
        (team_id,),
    ).fetchone()
    if row is None:
        raise not_found("팀")
    return row


@router.get("/teams", response_model=list[TeamOut])
def my_teams(user: User) -> list[dict[str, Any]]:
    """Teams I belong to (pending ones included), for the scope switcher."""
    with user_tx(user.claims) as conn:
        return conn.execute(
            f"""select {TEAM_COLS}, m.role as my_role, m.status as my_status, m.jersey as my_jersey,
                  (select count(*) from team_members x
                    where x.team_id = t.id and x.status = 'active') as member_count,
                  (select count(*) from team_members x
                    where x.team_id = t.id and x.status = 'pending') as pending_count
                from team_members m join teams t on t.id = m.team_id
                where m.user_id = auth.uid() order by t.name"""
        ).fetchall()


@router.post("/teams", status_code=status.HTTP_201_CREATED, response_model=CreatedTeamOut)
def create_team(body: TeamIn, user: User) -> dict[str, Any]:
    """Creates the team, makes me its admin and issues the first invite code."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            "select id from create_team(%s, %s::gender, %s::team_affiliation, %s, %s, %s, %s)",
            (
                body.name,
                body.league,
                body.affiliation,
                body.description,
                body.region,
                body.requires_approval,
                body.jersey,
            ),
        ).fetchone()
        team = _team(conn, row["id"])
        team["invite"] = _current_invite(conn, row["id"])
        return team


@router.get("/teams/{team_id}", response_model=TeamOut)
def read_team(team_id: UUID, user: User) -> dict[str, Any]:
    with db_errors(), user_tx(user.claims) as conn:
        return _team(conn, team_id)


@router.patch("/teams/{team_id}", response_model=TeamOut)
def update_team(team_id: UUID, body: TeamPatch, user: User) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="바꿀 내용이 없어요")
    sets = ", ".join(f"{k} = %({k})s" for k in changes)
    with db_errors(), user_tx(user.claims) as conn:
        done = conn.execute(
            f"update teams set {sets} where id = %(id)s returning id", {**changes, "id": team_id}
        ).fetchone()
        if done is None:
            # RLS hides the row from non-admins, so "not updated" means no permission
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, detail="운영진만 팀 정보를 바꿀 수 있어요"
            )
        return _team(conn, team_id)


@router.delete("/teams/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_team(
    team_id: UUID, user: User, confirm_name: Annotated[str, Query(min_length=1)]
) -> None:
    with db_errors(), user_tx(user.claims) as conn:
        conn.execute("select delete_team(%s, %s)", (team_id, confirm_name))


@router.get("/teams/{team_id}/members", response_model=list[MemberOut])
def list_members(team_id: UUID, user: User) -> list[dict[str, Any]]:
    """`display_name` is "본명 #등번호", built fresh from the profile and this team's number."""
    with user_tx(user.claims) as conn:
        return conn.execute(
            """select user_id, name, jersey, display_name, role, status, title, player_role,
                      dominant_hand, experience, joined_at
               from team_roster where team_id = %s
               order by status desc, role, jersey nulls last, name""",
            (team_id,),
        ).fetchall()


@router.patch("/teams/{team_id}/members/{member_id}", response_model=MemberChangeOut)
def update_member(team_id: UUID, member_id: UUID, body: MemberPatch, user: User) -> dict[str, Any]:
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail="바꿀 내용이 없어요")
    sets = ", ".join(f"{k} = %({k})s" for k in changes)
    extra = ", approved_by = auth.uid()" if changes.get("status") == "active" else ""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            f"""update team_members set {sets}{extra}
                where team_id = %(team)s and user_id = %(member)s
                returning team_id, user_id, role, status, jersey, title""",
            {**changes, "team": team_id, "member": member_id},
        ).fetchone()
        if row is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="바꿀 수 없는 팀원이에요")
        return row


@router.delete("/teams/{team_id}/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(team_id: UUID, member_id: UUID, user: User) -> None:
    """Leave the team (my own id) or, as an admin, remove someone."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            "delete from team_members where team_id = %s and user_id = %s returning user_id",
            (team_id, member_id),
        ).fetchone()
        if row is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="내보낼 수 없는 팀원이에요")


def _current_invite(conn: Any, team_id: UUID) -> dict[str, Any] | None:
    return conn.execute(
        """select code, token, expires_at, max_uses, used_count, requires_approval
           from team_invites
           where team_id = %s and revoked_at is null and expires_at > now()
           order by created_at desc limit 1""",
        (team_id,),
    ).fetchone()


@router.get("/teams/{team_id}/invite", response_model=InviteOut)
def read_invite(team_id: UUID, user: User) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        inv = _current_invite(conn, team_id)
    if inv is None:
        raise not_found("초대 코드")
    return inv


@router.post(
    "/teams/{team_id}/invite", status_code=status.HTTP_201_CREATED, response_model=InviteOut
)
def reissue_invite(team_id: UUID, user: User) -> dict[str, Any]:
    """New code and link; the previous ones stop working at once."""
    with db_errors(), user_tx(user.claims) as conn:
        conn.execute("select issue_team_invite(%s)", (team_id,))
        inv = _current_invite(conn, team_id)
        assert inv is not None
        return inv


@router.post("/invites/preview", response_model=PreviewOut)
def preview_invite(body: CodeIn, user: User) -> dict[str, Any]:
    """What a not-yet-member sees before joining: team card, member count, who invited."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute("select * from preview_invite(%s)", (body.code,)).fetchone()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="코드를 다시 확인해 주세요")
    row["inviter_display_name"] = None
    if row["inviter_name"]:
        jersey = f" #{row['inviter_jersey']}" if row["inviter_jersey"] else ""
        row["inviter_display_name"] = f"{row['inviter_name']}{jersey}"
    return row


@router.post("/invites/join", status_code=status.HTTP_201_CREATED, response_model=JoinOut)
def join_with_code(body: CodeIn, user: User) -> dict[str, Any]:
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute(
            "select team_id, user_id, role, status, jersey from join_team(%s, %s)",
            (body.code, body.jersey),
        ).fetchone()
    if row is None or row["team_id"] is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="코드를 다시 확인해 주세요")
    return row


# ── Team report (admins) ────────────────────────────────
class AreaMinutes(BaseModel):
    area: str
    minutes: int


class ReportEvent(BaseModel):
    id: UUID
    title: str
    type: str
    start_at: datetime
    going: int
    not_going: int
    unanswered: int


class TeamReportOut(BaseModel):
    weeks: int
    members: int
    trainings: int
    trainings_prev: int
    attendance_avg: float | None  # people marked "going", per past training
    attendance_rate: float | None  # attendance_avg / members, 0–1
    schedules: int
    response_rate: float | None  # answers / (members × past schedules), 0–1
    mood: float | None  # 1–5, only when 3+ people logged; personal logs stay private
    mood_people: int
    areas: list[AreaMinutes]
    upcoming: list[ReportEvent]


@router.get("/teams/{team_id}/report", response_model=TeamReportOut)
def team_report(
    team_id: UUID, user: User, weeks: Annotated[int, Query(ge=1, le=12)] = 4
) -> dict[str, Any]:
    """Admins only: training count, attendance, RSVP answers, team mood and area minutes."""
    with db_errors(), user_tx(user.claims) as conn:
        row = conn.execute("select team_report(%s, %s) as r", (team_id, weeks)).fetchone()
    assert row is not None
    r = row["r"]
    members = r["members"] or 0
    avg = float(r["attendance_avg"]) if r["attendance_avg"] is not None else None
    possible = members * (r["schedules"] or 0)
    return {
        **r,
        "attendance_avg": avg,
        "attendance_rate": round(avg / members, 3) if avg is not None and members else None,
        "response_rate": round(r["answered"] / possible, 3) if possible else None,
        "mood": float(r["mood"]) if r["mood"] is not None else None,
        "mood_people": r["mood_people"] or 0,
    }

"""Service admin tools: drill review. Only people listed in app_admins (0015) get past the
first check; the database functions check again before changing anything."""

import json
from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import CurrentUser, get_current_user
from app.db import user_tx
from app.errors import db_errors

router = APIRouter(prefix="/admin", tags=["admin"])
User = Annotated[CurrentUser, Depends(get_current_user)]

Review = Literal["draft", "in_review", "approved"]
TARGET = 300  # 1차 목표 드릴 수


class AdminMe(BaseModel):
    is_admin: bool


class Similar(BaseModel):
    id: UUID
    name: str


class Variant(BaseModel):
    stage: Literal["easy", "standard", "hard"]
    hand: Literal["right", "left"] | None


class AdminDrill(BaseModel):
    id: UUID
    name: str
    purpose: str
    area: str | None
    level: int | None
    stage: Literal["easy", "standard", "hard"]
    hand: Literal["right", "left"] | None
    base_drill_id: UUID | None
    gender_scope: str
    min_players: int
    max_players: int
    review_status: Review
    reviewer_name: str | None
    reviewed_at: datetime | None
    coaching_points: list[str]
    animation: dict[str, Any] | None
    variants: list[Variant]  # the family of a base drill (itself included)
    similar: list[Similar]  # other base drills in the same area with mostly the same skills
    last_note: str | None


class AdminSummary(BaseModel):
    target: int
    total: int
    draft: int
    in_review: int
    approved: int
    solo: int  # drills one person can do alone


class AdminDrillsOut(BaseModel):
    summary: AdminSummary
    drills: list[AdminDrill]


class ReviewIn(BaseModel):
    status: Review
    note: str | None = Field(default=None, max_length=300)
    min_players: int | None = Field(default=None, ge=1, le=30)
    max_players: int | None = Field(default=None, ge=1, le=30)
    level: int | None = Field(default=None, ge=1, le=5)
    coaching_points: list[str] | None = Field(default=None, max_length=8)


def _is_admin(conn: Any) -> bool:
    row = conn.execute("select is_app_admin() as ok").fetchone()
    return bool(row and row["ok"])


@router.get("/me", response_model=AdminMe)
def admin_me(user: User) -> dict[str, Any]:
    with user_tx(user.claims) as conn:
        return {"is_admin": _is_admin(conn)}


def _texts(raw: Any) -> list[str]:
    out = []
    for x in raw or []:
        if isinstance(x, str):
            out.append(x)
        elif isinstance(x, dict) and isinstance(x.get("text"), str):
            out.append(x["text"])
    return out


def _similar(rows: list[dict[str, Any]]) -> dict[Any, list[dict[str, Any]]]:
    """Base drills in the same area whose skills mostly overlap (Jaccard ≥ 0.6)."""
    bases = [r for r in rows if r["base_drill_id"] is None and r["area"]]
    out: dict[Any, list[dict[str, Any]]] = {}
    for r in bases:
        mine = set(r["skills"] or [])
        scored = []
        for o in bases:
            if o["id"] == r["id"] or o["area"] != r["area"]:
                continue
            theirs = set(o["skills"] or [])
            union = mine | theirs
            score = len(mine & theirs) / len(union) if union else 0
            if score >= 0.6 and abs((o["level"] or 0) - (r["level"] or 0)) <= 1:
                scored.append((score, o["name"], o))
        scored.sort(key=lambda t: (-t[0], t[1]))
        out[r["id"]] = [{"id": o["id"], "name": o["name"]} for _, _, o in scored[:2]]
    return out


@router.get("/drills", response_model=AdminDrillsOut)
def admin_drills(user: User) -> dict[str, Any]:
    with db_errors(), user_tx(user.claims) as conn:
        if not _is_admin(conn):
            raise HTTPException(status.HTTP_403_FORBIDDEN, detail="관리자만 볼 수 있어요")
        rows = conn.execute(
            """select d.id, d.name, d.purpose, d.area::text as area, d.level,
                      d.stage::text as stage,
                      d.hand::text as hand, d.base_drill_id, d.gender_scope::text as gender_scope,
                      d.min_players, d.max_players, d.review_status::text as review_status,
                      p.name as reviewer_name, d.reviewed_at, d.coaching_points, d.animation,
                      array(select s.name from drill_skills ds join skills s on s.id = ds.skill_id
                             where ds.drill_id = d.id order by s.name) as skills,
                      (select r.note from drill_reviews r where r.drill_id = d.id
                        order by r.created_at desc limit 1) as last_note
                 from drills d
                 left join profiles p on p.id = d.reviewed_by
                order by coalesce(d.base_drill_id, d.id), d.base_drill_id nulls first,
                         d.stage, d.hand nulls first"""
        ).fetchall()
    family: dict[Any, list[dict[str, Any]]] = {}
    for r in rows:
        family.setdefault(r["base_drill_id"] or r["id"], []).append(
            {"stage": r["stage"], "hand": r["hand"]}
        )
    similar = _similar(rows)
    # Base drills first by name; variants follow their base so the table reads as families.
    drills = [
        {
            **r,
            "coaching_points": _texts(r["coaching_points"]),
            "variants": family.get(r["id"], []) if r["base_drill_id"] is None else [],
            "similar": similar.get(r["id"], []),
        }
        for r in rows
    ]
    count = {k: sum(1 for r in rows if r["review_status"] == k) for k in Review.__args__}
    return {
        "summary": {
            "target": TARGET,
            "total": len(rows),
            **count,
            "solo": sum(1 for r in rows if r["min_players"] == 1),
        },
        "drills": drills,
    }


@router.post("/drills/{drill_id}/review", status_code=status.HTTP_204_NO_CONTENT)
def review_drill(drill_id: UUID, body: ReviewIn, user: User) -> None:
    if (
        body.min_players is not None
        and body.max_players is not None
        and body.min_players > body.max_players
    ):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="최소 인원이 최대 인원보다 많아요"
        )
    if body.status == "in_review" and not (body.note or "").strip():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, detail="수정 요청에는 이유를 적어 주세요"
        )
    points = [p.strip() for p in body.coaching_points or [] if p.strip()]
    with db_errors(), user_tx(user.claims) as conn:
        conn.execute(
            "select review_drill(%s, %s::review_state, %s, %s, %s, %s, %s::jsonb)",
            (
                drill_id,
                body.status,
                body.note,
                body.min_players,
                body.max_players,
                body.level,
                None if body.coaching_points is None else json.dumps(points, ensure_ascii=False),
            ),
        )

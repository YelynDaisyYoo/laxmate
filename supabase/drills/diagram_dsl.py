"""Small helpers for writing drill diagrams (stored in drills.animation).

Field units: x 0..100 left→right, y 0..54 top→bottom. Half court: goal at (50, 47).
Full court: goals at (9, 27) and (91, 27). Wall court: the wall is the top edge.
Sides: "a" = working side (navy), "b" = opponents / pressure (white, red ring), "c" = coach.
The web renderer is web/src/components/drills/drill-diagram.tsx.
"""

from typing import Any

Pt = tuple[float, float]


def P(
    pid: str, side: str, x: float, y: float, label: str | None = None
) -> dict[str, Any]:
    p: dict[str, Any] = {"id": pid, "side": side, "at": [x, y]}
    if label:
        p["label"] = label
    return p


def mv(
    who: str, x: float, y: float, via: Pt | None = None, dodge: bool = False
) -> dict[str, Any]:
    m: dict[str, Any] = {"who": who, "to": [x, y]}
    if via:
        m["via"] = list(via)
    if dodge:
        m["kind"] = "dodge"
    return m


def ps(a: str, b: str, via: Pt | None = None) -> dict[str, Any]:
    p: dict[str, Any] = {"from": a, "to": b}
    if via:
        p["via"] = list(via)
    return p


def step(
    *items: dict[str, Any],
    shot: str | None = None,
    shot_to: Pt | None = None,
    scoop: str | None = None,
    drop: list[str] | None = None,
) -> dict[str, Any]:
    s: dict[str, Any] = {}
    moves = [i for i in items if "who" in i]
    passes = [i for i in items if "from" in i]
    if moves:
        s["moves"] = moves
    if passes:
        s["passes"] = passes
    if shot:
        s["shot"] = {"from": shot, **({"to": list(shot_to)} if shot_to else {})}
    if scoop:
        s["scoop"] = {"who": scoop}
    if drop:
        s["drop"] = drop
    return s


def D(
    court: str,
    players: list[dict[str, Any]],
    steps: list[dict[str, Any]],
    alt: str,
    cones: list[Pt] | None = None,
    balls: list[Pt] | None = None,
    ball: str | list[str] | None = None,
) -> dict[str, Any]:
    d: dict[str, Any] = {
        "v": 1,
        "court": court,
        "players": players,
        "steps": steps,
        "alt": alt,
    }
    if cones:
        d["cones"] = [list(c) for c in cones]
    if balls:
        d["balls"] = [list(b) for b in balls]
    if ball is not None:
        d["ball"] = ball
    return d


def check(key: str, d: dict[str, Any], drill: dict[str, Any]) -> list[str]:
    """Problems with one diagram, checked against its drill."""
    errs: list[str] = []
    ids = [p["id"] for p in d["players"]]
    if len(ids) != len(set(ids)):
        errs.append("duplicate player id")
    if not ids:
        errs.append("no players")

    def inside(pt: list[float], what: str) -> None:
        if not (2 <= pt[0] <= 98 and 2 <= pt[1] <= 52):
            errs.append(f"{what} off the court: {pt}")

    for p in d["players"]:
        inside(p["at"], p["id"])
        if p["side"] not in ("a", "b", "c"):
            errs.append(f"bad side {p['side']}")
    for c in d.get("cones", []):
        inside(c, "cone")
    for b in d.get("balls", []):
        inside(b, "ball")
    holders = d.get("ball")
    for h in [holders] if isinstance(holders, str) else holders or []:
        if h not in ids:
            errs.append(f"ball holder {h} unknown")
    if len(d["steps"]) != len(drill["steps"]):
        errs.append(f"{len(d['steps'])} frames for {len(drill['steps'])} steps")
    for i, s in enumerate(d["steps"]):
        for m in s.get("moves", []):
            if m["who"] not in ids:
                errs.append(f"step {i + 1}: move of unknown {m['who']}")
            inside(m["to"], f"step {i + 1} {m['who']}")
        for p in s.get("passes", []):
            if p["from"] not in ids or p["to"] not in ids:
                errs.append(f"step {i + 1}: pass {p['from']}→{p['to']} unknown")
        if "shot" in s and s["shot"]["from"] not in ids:
            errs.append(f"step {i + 1}: shot by unknown")
        if "shot" in s and "to" not in s["shot"] and d["court"] not in ("half", "full"):
            errs.append(f"step {i + 1}: shot with no goal on this court")
        if "scoop" in s and s["scoop"]["who"] not in ids:
            errs.append(f"step {i + 1}: scoop by unknown")
    if drill["goals_required"] and d["court"] not in ("half", "full"):
        errs.append("drill needs a goal but the court has none")
    if drill["requires_goalie"] and "G" not in ids:
        errs.append("drill needs a goalie but there is no G")
    if not d["alt"].strip():
        errs.append("no alt text")
    return [f"{key}: {e}" for e in errs]

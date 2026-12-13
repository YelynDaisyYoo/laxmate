"""Kakao Local search for training places.

The browser never sends coordinates or addresses to be saved. It sends the search words
and the Kakao place id the user picked; the server searches again and stores what Kakao
returned. Strings typed by hand are never stored as an address.
"""

from dataclasses import dataclass

from app.services.http import GetJson

KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json"


@dataclass(frozen=True)
class PlaceCandidate:
    kakao_place_id: str | None
    name: str
    road_address: str
    jibun_address: str | None
    lat: float
    lng: float


def _in_korea(lat: float, lng: float) -> bool:
    return 33 <= lat <= 39 and 124 <= lng <= 132


def search_places(
    query: str, get_json: GetJson, rest_key: str, size: int = 10
) -> list[PlaceCandidate]:
    """Keyword search first (place names), then address search (pasted road addresses)."""
    q = query.strip()
    if not q:
        return []
    headers = {"Authorization": f"KakaoAK {rest_key}"}
    out: list[PlaceCandidate] = []

    kw = get_json(KEYWORD_URL, {"query": q, "size": str(min(size, 15))}, headers)
    for d in kw.get("documents", []):
        road = (d.get("road_address_name") or "").strip()
        if not road:
            continue
        lat, lng = float(d["y"]), float(d["x"])
        if _in_korea(lat, lng):
            out.append(
                PlaceCandidate(
                    str(d.get("id") or "") or None,
                    str(d.get("place_name") or "")[:30],
                    road[:120],
                    (d.get("address_name") or None),
                    lat,
                    lng,
                )
            )

    if not out:
        ad = get_json(ADDRESS_URL, {"query": q, "size": str(min(size, 30))}, headers)
        for d in ad.get("documents", []):
            road_obj = d.get("road_address") or {}
            road = (road_obj.get("address_name") or "").strip()
            if not road:
                continue
            lat, lng = float(d["y"]), float(d["x"])
            if _in_korea(lat, lng):
                name = (road_obj.get("building_name") or "").strip() or road
                jibun = ((d.get("address") or {}).get("address_name")) or None
                out.append(PlaceCandidate(None, name[:30], road[:120], jibun, lat, lng))
    return out[:size]


def pick(
    candidates: list[PlaceCandidate], kakao_place_id: str | None, road_address: str
) -> PlaceCandidate | None:
    """The candidate the user chose, matched against a fresh server-side search."""
    for c in candidates:
        if kakao_place_id and c.kakao_place_id == kakao_place_id:
            return c
    for c in candidates:
        if not kakao_place_id and c.road_address == road_address:
            return c
    return None

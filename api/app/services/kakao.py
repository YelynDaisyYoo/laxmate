"""Kakao Local keyword search for training places, used the way Kakao's terms allow.

Kakao does not allow storing Local API results (addresses, coordinates, place names) on our
side. What may be stored is the Kakao place id and what the user typed. So:

* Search results are shown live and never saved.
* A saved place keeps only the place id, the user's search words and the team's own label.
* When a screen needs the address or coordinates, the server searches again with the saved
  words and finds the same id. Nothing from that answer is stored or cached.
* The Kakao Map link is built from the id alone (no API call).
"""

from dataclasses import dataclass

from app.services.http import GetJson

KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"
PAGE_SIZE = 15  # Kakao's maximum for keyword search
FIND_PAGES = 3  # how far a re-search looks for a saved id (45 results)


@dataclass(frozen=True)
class LivePlace:
    """One live search result. Shown to the user, never written to the database."""

    kakao_place_id: str
    place_name: str
    road_address: str | None
    address: str | None
    category: str | None
    lat: float
    lng: float

    @property
    def map_url(self) -> str:
        return place_page_url(self.kakao_place_id)

    def public(self) -> dict[str, object]:
        return {
            "kakao_place_id": self.kakao_place_id,
            "place_name": self.place_name,
            "road_address": self.road_address,
            "address": self.address,
            "category": self.category,
            "lat": self.lat,
            "lng": self.lng,
            "map_url": self.map_url,
        }


def place_page_url(kakao_place_id: str) -> str:
    return f"https://place.map.kakao.com/{kakao_place_id}"


def _in_korea(lat: float, lng: float) -> bool:
    return 33 <= lat <= 39 and 124 <= lng <= 132


def _page(query: str, page: int, get_json: GetJson, rest_key: str) -> tuple[list[LivePlace], bool]:
    payload = get_json(
        KEYWORD_URL,
        {"query": query, "page": str(page), "size": str(PAGE_SIZE)},
        {"Authorization": f"KakaoAK {rest_key}"},
    )
    out: list[LivePlace] = []
    for d in payload.get("documents", []) if isinstance(payload, dict) else []:
        pid = str(d.get("id") or "")
        try:
            lat, lng = float(d["y"]), float(d["x"])
        except (KeyError, TypeError, ValueError):
            continue
        if not pid.isdigit() or not _in_korea(lat, lng):
            continue
        out.append(
            LivePlace(
                kakao_place_id=pid,
                place_name=str(d.get("place_name") or ""),
                road_address=(d.get("road_address_name") or None),
                address=(d.get("address_name") or None),
                category=(d.get("category_name") or None),
                lat=lat,
                lng=lng,
            )
        )
    meta = payload.get("meta") if isinstance(payload, dict) else None
    is_end = bool((meta or {}).get("is_end", True))
    return out, is_end


def clean_query(query: str) -> str:
    return " ".join(query.split())[:80]


def search(query: str, get_json: GetJson, rest_key: str) -> list[LivePlace]:
    q = clean_query(query)
    if len(q) < 2:
        return []
    return _page(q, 1, get_json, rest_key)[0]


def find(query: str, kakao_place_id: str, get_json: GetJson, rest_key: str) -> LivePlace | None:
    """Search again with the saved words and return the result with the saved id."""
    q = clean_query(query)
    if len(q) < 2:
        return None
    for page in range(1, FIND_PAGES + 1):
        results, is_end = _page(q, page, get_json, rest_key)
        for r in results:
            if r.kakao_place_id == kakao_place_id:
                return r
        if is_end:
            break
    return None

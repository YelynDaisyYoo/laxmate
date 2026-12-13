"""Road-address search for training places (행정안전부 도로명주소 검색 API, business.juso.go.kr).

The browser never sends an address to be saved. It sends the search words and the building
management number (bdMgtSn) of the result the user picked; the server searches again and
stores what the address service returned. Strings typed by hand are never stored as an address.

Coordinates come from the separate 좌표제공 API, which needs its own approval key. Without that
key, or when it fails, a place is saved without coordinates and the map link searches by address.
"""

import math
import re
from dataclasses import dataclass, field

from app.services.http import GetJson

SEARCH_URL = "https://business.juso.go.kr/addrlink/addrLinkApi.do"
COORD_URL = "https://business.juso.go.kr/addrlink/addrCoordApi.do"

# Keys that are wrong or expired: our setup problem, not the user's search words.
KEY_ERRORS = {"E0001", "E0014"}
# Characters the address service rejects in a keyword.
_REJECTED = re.compile(r"[%=><\[\]]")


class JusoError(Exception):
    """The address service refused the request (errorCode other than "0")."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code

    @property
    def is_key_problem(self) -> bool:
        return self.code in KEY_ERRORS


@dataclass(frozen=True)
class PlaceCandidate:
    bd_mgt_sn: str  # 건물관리번호: stable id of the building
    name: str  # building name, or the road address when the building has none
    road_address: str  # 도로명주소 without the reference part, e.g. "경기도 용인시 … 외대로 81"
    jibun_address: str | None
    zip_code: str | None
    # Inputs for the coordinate API; kept on the server, never sent to the browser.
    coord_keys: dict[str, str] = field(default_factory=dict, compare=False, repr=False)

    def public(self) -> dict[str, str | None]:
        return {
            "bd_mgt_sn": self.bd_mgt_sn,
            "name": self.name,
            "road_address": self.road_address,
            "jibun_address": self.jibun_address,
            "zip_code": self.zip_code,
        }


def _results(payload: object) -> dict:
    results = payload.get("results") if isinstance(payload, dict) else None
    if not isinstance(results, dict):
        raise JusoError("BAD_RESPONSE", "응답 형식이 달라요")
    common = results.get("common") or {}
    code = str(common.get("errorCode", ""))
    if code != "0":
        raise JusoError(code or "UNKNOWN", str(common.get("errorMessage", "")))
    return results


def clean_keyword(query: str) -> str:
    return " ".join(_REJECTED.sub(" ", query).split())


def search_places(
    query: str, get_json: GetJson, confm_key: str, size: int = 10
) -> list[PlaceCandidate]:
    q = clean_keyword(query)
    if len(q) < 2:
        return []
    payload = get_json(
        SEARCH_URL,
        {
            "confmKey": confm_key,
            "currentPage": "1",
            "countPerPage": str(min(size, 100)),
            "keyword": q,
            "resultType": "json",
        },
        {},
    )
    out: list[PlaceCandidate] = []
    for j in _results(payload).get("juso") or []:
        road = str(j.get("roadAddrPart1") or "").strip()
        sn = str(j.get("bdMgtSn") or "").strip()
        if not road or not sn.isdigit() or len(road) > 120:
            continue
        building = str(j.get("bdNm") or "").strip()
        zip_code = str(j.get("zipNo") or "").strip()
        out.append(
            PlaceCandidate(
                bd_mgt_sn=sn,
                name=(building or road)[:30],
                road_address=road,
                jibun_address=(str(j.get("jibunAddr") or "").strip()[:120] or None),
                zip_code=zip_code if re.fullmatch(r"[0-9]{5}", zip_code) else None,
                coord_keys={
                    k: str(j.get(k) or "")
                    for k in ("admCd", "rnMgtSn", "udrtYn", "buldMnnm", "buldSlno")
                },
            )
        )
    return out[:size]


def pick(
    candidates: list[PlaceCandidate], bd_mgt_sn: str | None, road_address: str
) -> PlaceCandidate | None:
    """The candidate the user chose, matched against a fresh server-side search."""
    for c in candidates:
        if bd_mgt_sn and c.bd_mgt_sn == bd_mgt_sn:
            return c
    if not bd_mgt_sn:
        for c in candidates:
            if c.road_address == road_address:
                return c
    return None


def coordinates(
    place: PlaceCandidate, get_json: GetJson, coord_key: str
) -> tuple[float, float] | None:
    """(lat, lng) in WGS84 for a search result, or None if the service has no answer."""
    if not all(place.coord_keys.get(k) for k in ("admCd", "rnMgtSn", "buldMnnm")):
        return None
    payload = get_json(
        COORD_URL, {"confmKey": coord_key, **place.coord_keys, "resultType": "json"}, {}
    )
    rows = _results(payload).get("juso") or []
    if not rows:
        return None
    try:
        x, y = float(rows[0]["entX"]), float(rows[0]["entY"])
    except (KeyError, TypeError, ValueError):
        return None
    lat, lng = utmk_to_wgs84(x, y)
    if not (33 <= lat <= 39 and 124 <= lng <= 132):
        return None
    return round(lat, 7), round(lng, 7)


# ── UTM-K (GRS80, EPSG:5179) → WGS84 ─────────────────────────────────────
# The coordinate API answers in UTM-K. GRS80 and WGS84 differ by under a millimetre,
# so an inverse transverse Mercator on GRS80 is enough.
_A = 6378137.0
_F = 1 / 298.257222101
_E2 = _F * (2 - _F)
_EP2 = _E2 / (1 - _E2)
_K0 = 0.9996
_LAT0 = math.radians(38.0)
_LON0 = math.radians(127.5)
_FE, _FN = 1_000_000.0, 2_000_000.0


def _meridian(phi: float) -> float:
    e2, e4, e6 = _E2, _E2**2, _E2**3
    return _A * (
        (1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
        - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
        + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi)
        - (35 * e6 / 3072) * math.sin(6 * phi)
    )


def utmk_to_wgs84(x: float, y: float) -> tuple[float, float]:
    m = _meridian(_LAT0) + (y - _FN) / _K0
    mu = m / (_A * (1 - _E2 / 4 - 3 * _E2**2 / 64 - 5 * _E2**3 / 256))
    e1 = (1 - math.sqrt(1 - _E2)) / (1 + math.sqrt(1 - _E2))
    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1**3 / 32) * math.sin(2 * mu)
        + (21 * e1**2 / 16 - 55 * e1**4 / 32) * math.sin(4 * mu)
        + (151 * e1**3 / 96) * math.sin(6 * mu)
        + (1097 * e1**4 / 512) * math.sin(8 * mu)
    )
    sin1, cos1, tan1 = math.sin(phi1), math.cos(phi1), math.tan(phi1)
    c1 = _EP2 * cos1**2
    t1 = tan1**2
    n1 = _A / math.sqrt(1 - _E2 * sin1**2)
    r1 = _A * (1 - _E2) / (1 - _E2 * sin1**2) ** 1.5
    d = (x - _FE) / (n1 * _K0)
    lat = phi1 - (n1 * tan1 / r1) * (
        d**2 / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1**2 - 9 * _EP2) * d**4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1**2 - 252 * _EP2 - 3 * c1**2) * d**6 / 720
    )
    lng = (
        _LON0
        + (
            d
            - (1 + 2 * t1 + c1) * d**3 / 6
            + (5 - 2 * c1 + 28 * t1 - 3 * c1**2 + 8 * _EP2 + 24 * t1**2) * d**5 / 120
        )
        / cos1
    )
    return math.degrees(lat), math.degrees(lng)

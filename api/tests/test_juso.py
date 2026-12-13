import math

import pytest

from app.services.juso import (
    JusoError,
    clean_keyword,
    coordinates,
    pick,
    search_places,
    utmk_to_wgs84,
)

ROW = {
    "roadAddr": "경기도 용인시 처인구 모현읍 외대로 81 (한국외국어대학교)",
    "roadAddrPart1": "경기도 용인시 처인구 모현읍 외대로 81",
    "jibunAddr": "경기도 용인시 처인구 모현읍 왕산리 89 한국외국어대학교",
    "zipNo": "17035",
    "bdNm": "한국외국어대학교",
    "bdMgtSn": "4146125321100890000000001",
    "admCd": "4146125321",
    "rnMgtSn": "414614000001",
    "udrtYn": "0",
    "buldMnnm": "81",
    "buldSlno": "0",
}


def ok(juso):
    return {"results": {"common": {"errorCode": "0", "errorMessage": "정상"}, "juso": juso}}


def test_search_sends_key_and_keyword_and_hides_coordinate_inputs():
    calls = []

    def fake(url, params, headers):
        calls.append((url, params))
        return ok([ROW, {**ROW, "bdMgtSn": "", "roadAddrPart1": "번호 없음"}])

    out = search_places("  외대로 81  ", fake, "KEY")
    assert len(out) == 1
    assert calls[0][1]["confmKey"] == "KEY"
    assert calls[0][1]["keyword"] == "외대로 81"
    assert calls[0][1]["resultType"] == "json"
    public = out[0].public()
    assert public["road_address"] == "경기도 용인시 처인구 모현읍 외대로 81"
    assert public["name"] == "한국외국어대학교"
    assert public["zip_code"] == "17035"
    assert "admCd" not in public and "coord_keys" not in public


def test_building_without_name_uses_road_address_as_name():
    out = search_places("외대로 81", lambda *a: ok([{**ROW, "bdNm": ""}]), "K")
    assert out[0].name == "경기도 용인시 처인구 모현읍 외대로 81"[:30]


def test_no_results_and_null_list():
    assert search_places("외대로 81", lambda *a: ok([]), "K") == []
    assert search_places("외대로 81", lambda *a: ok(None), "K") == []


def test_rejected_characters_are_removed_before_calling():
    assert clean_keyword("외대로<81>=%") == "외대로 81"
    assert search_places("%%", lambda *a: pytest.fail("should not call"), "K") == []


@pytest.mark.parametrize(
    ("code", "key_problem"), [("E0001", True), ("E0014", True), ("E0006", False)]
)
def test_service_errors(code, key_problem):
    def fake(*a):
        return {"results": {"common": {"errorCode": code, "errorMessage": "x"}, "juso": None}}

    with pytest.raises(JusoError) as exc:
        search_places("외대로 81", fake, "K")
    assert exc.value.is_key_problem is key_problem


def test_unexpected_payload_is_an_error():
    with pytest.raises(JusoError):
        search_places("외대로 81", lambda *a: {"oops": 1}, "K")


def test_pick_by_building_number_then_by_address():
    c = search_places("외대로 81", lambda *a: ok([ROW]), "K")
    assert pick(c, ROW["bdMgtSn"], "anything") is c[0]
    assert pick(c, "9999999999", ROW["roadAddrPart1"]) is None  # wrong id never falls back
    assert pick(c, None, ROW["roadAddrPart1"]) is c[0]
    assert pick(c, None, "가짜 주소") is None


# ── coordinates ──
def _forward(lat_deg, lng_deg):
    """Independent forward transverse Mercator (Snyder) for UTM-K, to check the inverse."""
    a, f = 6378137.0, 1 / 298.257222101
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    k0, lat0, lon0 = 0.9996, math.radians(38), math.radians(127.5)
    phi, lam = math.radians(lat_deg), math.radians(lng_deg)

    def m(p):
        return a * (
            (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * p
            - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * p)
            + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * p)
            - (35 * e2**3 / 3072) * math.sin(6 * p)
        )

    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    t = math.tan(phi) ** 2
    c = ep2 * math.cos(phi) ** 2
    aa = (lam - lon0) * math.cos(phi)
    x = 1_000_000 + k0 * n * (
        aa + (1 - t + c) * aa**3 / 6 + (5 - 18 * t + t**2 + 72 * c - 58 * ep2) * aa**5 / 120
    )
    y = 2_000_000 + k0 * (
        m(phi)
        - m(lat0)
        + n
        * math.tan(phi)
        * (
            aa**2 / 2
            + (5 - t + 9 * c + 4 * c**2) * aa**4 / 24
            + (61 - 58 * t + t**2 + 600 * c - 330 * ep2) * aa**6 / 720
        )
    )
    return x, y


def test_utmk_origin_is_38n_127_5e():
    lat, lng = utmk_to_wgs84(1_000_000, 2_000_000)
    assert lat == pytest.approx(38.0, abs=1e-9)
    assert lng == pytest.approx(127.5, abs=1e-9)


@pytest.mark.parametrize(
    ("lat", "lng"),
    [(37.5663, 126.9779), (37.3375, 127.2650), (35.1796, 129.0756), (33.4996, 126.5312)],
)
def test_utmk_round_trip_within_a_few_centimetres(lat, lng):
    back = utmk_to_wgs84(*_forward(lat, lng))
    assert back[0] == pytest.approx(lat, abs=3e-7)
    assert back[1] == pytest.approx(lng, abs=3e-7)


def test_coordinates_call_uses_the_search_result_codes():
    place = search_places("외대로 81", lambda *a: ok([ROW]), "K")[0]
    x, y = _forward(37.3375, 127.2650)
    seen = {}

    def fake(url, params, headers):
        seen.update(params)
        return ok([{"entX": str(x), "entY": str(y)}])

    lat, lng = coordinates(place, fake, "COORD")
    assert seen["confmKey"] == "COORD" and seen["admCd"] == "4146125321"
    assert seen["buldMnnm"] == "81"
    assert (lat, lng) == (pytest.approx(37.3375, abs=1e-6), pytest.approx(127.2650, abs=1e-6))


def test_coordinates_outside_korea_or_missing_are_dropped():
    place = search_places("외대로 81", lambda *a: ok([ROW]), "K")[0]
    assert coordinates(place, lambda *a: ok([]), "C") is None
    assert coordinates(place, lambda *a: ok([{"entX": "x", "entY": "1"}]), "C") is None
    assert coordinates(place, lambda *a: ok([{"entX": "0", "entY": "0"}]), "C") is None

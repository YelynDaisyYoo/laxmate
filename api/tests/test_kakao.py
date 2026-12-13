import pytest

from app.services.http import ExternalServiceError
from app.services.kakao import clean_query, find, place_page_url, search


def doc(pid, name="대운동장 인조잔디", x="127.2650", y="37.3375"):
    return {
        "id": pid,
        "place_name": name,
        "road_address_name": "경기 용인시 처인구 모현읍 외대로 81",
        "address_name": "경기 용인시 처인구 모현읍 왕산리 89",
        "category_name": "스포츠,레저 > 운동장",
        "x": x,
        "y": y,
    }


def page(docs, is_end=True):
    return {"documents": docs, "meta": {"is_end": is_end}}


def test_search_sends_key_and_keeps_only_korean_results_with_ids():
    calls = []

    def fake(url, params, headers):
        calls.append((params, headers))
        return page([doc("123"), doc("", "아이디 없음"), doc("555", "해외", x="-70", y="40")])

    out = search("  외대   운동장 ", fake, "REST")
    assert [r.kakao_place_id for r in out] == ["123"]
    assert calls[0][0]["query"] == "외대 운동장" and calls[0][0]["size"] == "15"
    assert calls[0][1]["Authorization"] == "KakaoAK REST"
    assert out[0].public()["map_url"] == "https://place.map.kakao.com/123"


def test_short_query_does_not_call():
    assert search(" a ", lambda *a: pytest.fail("no call"), "K") == []
    assert find("a", "1", lambda *a: pytest.fail("no call"), "K") is None


def test_find_looks_through_pages_until_the_saved_id():
    pages = {"1": page([doc("1")], is_end=False), "2": page([doc("2"), doc("123")], is_end=False)}
    seen = []

    def fake(url, params, headers):
        seen.append(params["page"])
        return pages[params["page"]]

    found = find("외대 운동장", "123", fake, "K")
    assert found is not None and found.road_address.endswith("외대로 81")
    assert seen == ["1", "2"]


def test_find_stops_at_last_page_or_after_three_pages():
    assert find("외대 운동장", "9", lambda *a: page([doc("1")], is_end=True), "K") is None
    calls = []

    def endless(url, params, headers):
        calls.append(1)
        return page([doc("1")], is_end=False)

    assert find("외대 운동장", "9", endless, "K") is None
    assert len(calls) == 3


def test_service_errors_pass_through():
    def fail(*a):
        raise ExternalServiceError("HTTP 401", 401)

    with pytest.raises(ExternalServiceError):
        search("외대 운동장", fail, "K")


def test_helpers():
    assert clean_query("a" * 100) == "a" * 80
    assert place_page_url("7") == "https://place.map.kakao.com/7"

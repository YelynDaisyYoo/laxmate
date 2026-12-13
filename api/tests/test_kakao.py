from app.services.kakao import pick, search_places

KW = {
    "documents": [
        {
            "id": "123",
            "place_name": "대운동장 인조잔디",
            "road_address_name": "경기 용인시 처인구 모현읍 외대로 81",
            "address_name": "경기 용인시 처인구 모현읍 왕산리 89",
            "x": "127.2",
            "y": "37.3",
        },
        {"id": "999", "place_name": "주소 없는 곳", "road_address_name": "", "x": "127", "y": "37"},
        {
            "id": "555",
            "place_name": "해외",
            "road_address_name": "Somewhere",
            "x": "-70",
            "y": "40",
        },
    ]
}


def test_keyword_search_keeps_only_korean_places_with_road_address():
    calls = []

    def fake(url, params, headers):
        calls.append((url, headers["Authorization"]))
        return KW

    out = search_places("외대 운동장", fake, "rest")
    assert [c.kakao_place_id for c in out] == ["123"]
    assert out[0].jibun_address.endswith("89")
    assert calls[0][1] == "KakaoAK rest"


def test_address_search_used_when_keyword_finds_nothing():
    def fake(url, params, headers):
        if "keyword" in url:
            return {"documents": []}
        return {
            "documents": [
                {
                    "x": "127.2",
                    "y": "37.3",
                    "address": {"address_name": "지번"},
                    "road_address": {
                        "address_name": "경기 용인시 처인구 모현읍 외대로 81",
                        "building_name": "",
                    },
                }
            ]
        }

    out = search_places("경기 용인시 처인구 모현읍 외대로 81", fake, "rest")
    assert out[0].kakao_place_id is None
    assert out[0].name == out[0].road_address


def test_pick_matches_by_id_then_by_road_address():
    out = search_places("x", lambda u, p, h: KW, "rest")
    assert pick(out, "123", "")
    assert pick(out, "nope", "") is None
    assert pick(out, None, "경기 용인시 처인구 모현읍 외대로 81")


def test_empty_query_makes_no_call():
    def fake(url, params, headers):
        raise AssertionError("should not be called")

    assert search_places("  ", fake, "rest") == []

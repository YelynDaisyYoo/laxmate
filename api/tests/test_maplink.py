from app.services.maplink import map_url, with_map_url


def test_map_link_uses_coordinates_when_present():
    assert map_url("외대 대운동장", "x", 37.3, 127.2) == (
        "https://map.kakao.com/link/map/%EC%99%B8%EB%8C%80%20%EB%8C%80%EC%9A%B4%EB%8F%99%EC%9E%A5,37.3,127.2"
    )


def test_map_link_searches_by_address_without_coordinates():
    url = map_url("이름", "경기도 용인시 처인구 모현읍 외대로 81", None, None)
    assert url.startswith("https://map.kakao.com/link/search/")
    assert "%20" in url and "," not in url


def test_rows_without_a_place_are_left_alone():
    assert with_map_url({"place_name": None, "road_address": None}, "place_name") == {
        "place_name": None,
        "road_address": None,
    }
    assert with_map_url(None) is None

from app.services.maplink import with_map_url


def test_map_link_built_from_the_place_id():
    assert with_map_url({"kakao_place_id": "123"})["map_url"] == "https://place.map.kakao.com/123"


def test_rows_without_a_place_are_left_alone():
    assert with_map_url({"place_name": None, "kakao_place_id": None}) == {
        "place_name": None,
        "kakao_place_id": None,
    }
    assert with_map_url(None) is None

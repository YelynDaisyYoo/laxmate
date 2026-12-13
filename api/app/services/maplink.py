"""Kakao Map links for saved places. Built from the place id: no API key, no API call."""

from typing import Any

from app.services.kakao import place_page_url


def with_map_url(
    row: dict[str, Any] | None, id_key: str = "kakao_place_id"
) -> dict[str, Any] | None:
    if row is None or not row.get(id_key):
        return row
    return {**row, "map_url": place_page_url(row[id_key])}

"""Links that open a saved place in Kakao Map. Plain web links: no API key, no API call."""

from typing import Any
from urllib.parse import quote


def map_url(name: str, road_address: str, lat: float | None, lng: float | None) -> str:
    if lat is not None and lng is not None:
        return f"https://map.kakao.com/link/map/{quote(name, safe='')},{lat},{lng}"
    return f"https://map.kakao.com/link/search/{quote(road_address, safe='')}"


def with_map_url(row: dict[str, Any] | None, name_key: str = "name") -> dict[str, Any] | None:
    if row is None or not row.get("road_address"):
        return row
    return {
        **row,
        "map_url": map_url(row[name_key], row["road_address"], row.get("lat"), row.get("lng")),
    }

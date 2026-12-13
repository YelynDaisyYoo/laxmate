"""Small JSON-over-HTTPS helper for outside services (YouTube, road-address search).

Uses the standard library so the API needs no extra runtime dependency. Every caller takes
a `get_json` function, which tests replace with a fake.
"""

import json
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from typing import Any

GetJson = Callable[[str, dict[str, str], dict[str, str]], Any]

TIMEOUT_SECONDS = 5


class ExternalServiceError(Exception):
    """The outside service failed or answered with something we cannot use."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def get_json(url: str, params: dict[str, str], headers: dict[str, str]) -> Any:
    query = urllib.parse.urlencode(params)
    req = urllib.request.Request(f"{url}?{query}" if query else url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:  # noqa: S310
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise ExternalServiceError(f"HTTP {exc.code}", exc.code) from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise ExternalServiceError(str(exc)) from exc

"""Writes the API's OpenAPI schema to api/openapi.json for the frontend's generated types.

    uv run python scripts/dump_openapi.py      (from api/)

CI runs this and fails if the committed file is out of date.
"""

import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app.main import create_app  # noqa: E402

out = pathlib.Path(__file__).resolve().parents[1] / "openapi.json"
schema = create_app().openapi()
out.write_text(
    json.dumps(schema, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8"
)
print(f"wrote {out.relative_to(out.parents[1])}")

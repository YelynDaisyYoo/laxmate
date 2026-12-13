from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings, read from environment variables (or api/.env locally)."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "local"  # local | dev | prod

    # Supabase project URL, e.g. https://abcd1234.supabase.co
    supabase_url: str = ""
    # Only needed if the Supabase project still signs tokens with the legacy HS256 secret.
    # Projects using asymmetric JWT signing keys are verified through the public JWKS instead.
    supabase_jwt_secret: str = ""

    # Postgres connection string from Supabase (Connect > Transaction pooler, port 6543).
    database_url: str = ""

    # Claude API. Empty key = rule-only mode (sessions and feedback still work).
    anthropic_api_key: str = ""
    llm_model: str = "claude-haiku-5-5"

    # 행정안전부 도로명주소 API (business.juso.go.kr) approval keys.
    # Search key empty = place search answers 503; everything else keeps working.
    # Coordinate key is optional: without it places are saved without coordinates.
    juso_search_key: str = ""
    juso_coord_key: str = ""
    # YouTube Data API key (playlist items). Empty = playlists answer 503.
    youtube_api_key: str = ""

    # Comma-separated list of allowed frontend origins.
    cors_origins: str = "http://localhost:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def jwks_url(self) -> str:
        return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"


@lru_cache
def get_settings() -> Settings:
    return Settings()

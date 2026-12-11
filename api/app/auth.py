"""Verify Supabase access tokens sent by the frontend.

The frontend signs in with Supabase Auth (email or Kakao) and sends the user's access
token as `Authorization: Bearer <token>`. The API checks the signature and expiry, then
uses the token's claims to act as that user in the database (see db.py).
"""

from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

AUDIENCE = "authenticated"
ASYMMETRIC_ALGS = ["RS256", "ES256"]

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None
    role: str
    claims: dict[str, Any]


@lru_cache
def _jwks_client(jwks_url: str) -> jwt.PyJWKClient:
    # Caches the signing keys so we don't fetch them on every request.
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=600)


def decode_token(token: str, settings: Settings) -> dict[str, Any]:
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError as exc:
        raise _unauthorized("Malformed token") from exc

    alg = header.get("alg")
    try:
        if alg == "HS256":
            if not settings.supabase_jwt_secret:
                raise _unauthorized("HS256 tokens are not accepted")
            return jwt.decode(
                token, settings.supabase_jwt_secret, algorithms=["HS256"], audience=AUDIENCE
            )
        if alg in ASYMMETRIC_ALGS:
            key = _jwks_client(settings.jwks_url).get_signing_key_from_jwt(token).key
            return jwt.decode(token, key, algorithms=ASYMMETRIC_ALGS, audience=AUDIENCE)
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Token expired") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized("Invalid token") from exc

    raise _unauthorized("Unsupported token algorithm")


def get_current_user(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> CurrentUser:
    if creds is None or creds.scheme.lower() != "bearer":
        raise _unauthorized("Missing bearer token")
    claims = decode_token(creds.credentials, settings)
    return CurrentUser(
        id=claims["sub"],
        email=claims.get("email"),
        role=claims.get("role", AUDIENCE),
        claims=claims,
    )


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )

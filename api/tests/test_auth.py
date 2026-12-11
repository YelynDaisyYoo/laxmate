from unittest.mock import MagicMock

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from tests.conftest import make_token


def test_me_without_token_is_401(client):
    res = client.get("/me")
    assert res.status_code == 401


def test_me_with_valid_hs256_token(client):
    res = client.get("/me", headers={"Authorization": f"Bearer {make_token()}"})
    assert res.status_code == 200
    assert res.json() == {"id": "user-123", "email": "player@example.com"}


def test_expired_token_is_401(client):
    token = make_token(exp_in=-10)
    res = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401
    assert res.json()["detail"] == "Token expired"


def test_wrong_audience_is_401(client):
    token = make_token(aud="anon")
    res = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


def test_token_signed_with_other_secret_is_401(client):
    forged = jwt.encode(
        {"sub": "x", "aud": "authenticated", "exp": 9999999999},
        "some-other-secret-that-is-long-enough",
        algorithm="HS256",
    )
    res = client.get("/me", headers={"Authorization": f"Bearer {forged}"})
    assert res.status_code == 401


def test_es256_token_verified_through_jwks(client, monkeypatch: pytest.MonkeyPatch):
    private_key = ec.generate_private_key(ec.SECP256R1())
    token = jwt.encode(
        {"sub": "user-es", "aud": "authenticated", "exp": 9999999999},
        private_key,
        algorithm="ES256",
        headers={"kid": "test-kid"},
    )
    fake_client = MagicMock()
    fake_client.get_signing_key_from_jwt.return_value.key = private_key.public_key()

    from app import auth

    monkeypatch.setattr(auth, "_jwks_client", lambda url: fake_client)
    res = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    assert res.json()["id"] == "user-es"

from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, Header, HTTPException, status
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from db import get_db, get_optional_db

MIN_TOKEN_LENGTH = 16
MAX_TOKEN_LENGTH = 256


def hash_client_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _validate_client_token(raw_token: str) -> str:
    token = raw_token.strip()
    if len(token) < MIN_TOKEN_LENGTH or len(token) > MAX_TOKEN_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"X-Client-Token must be between {MIN_TOKEN_LENGTH} and {MAX_TOKEN_LENGTH} characters.",
        )
    return token


def _get_or_create_anonymous_user(
    db: Database[dict[str, Any]], token_hash: str
) -> dict[str, Any]:
    users = db["users"]
    existing = users.find_one({"token_hash": token_hash})
    if existing is not None:
        return existing

    doc: dict[str, Any] = {
        "_id": str(uuid.uuid4()),
        "auth_provider": "anonymous",
        "token_hash": token_hash,
        "created_at": datetime.now(timezone.utc),
    }
    try:
        users.insert_one(doc)
        return doc
    except DuplicateKeyError:
        existing = users.find_one({"token_hash": token_hash})
        if existing is not None:
            return existing
        raise


def get_current_user(
    db: Database[dict[str, Any]] = Depends(get_db),
    x_client_token: str | None = Header(default=None, alias="X-Client-Token"),
) -> dict[str, Any]:
    """Resolve the current user from X-Client-Token (Phase 1 anonymous isolation).

    Extension point: verify an auth provider JWT from `Authorization: Bearer <token>`
    before falling back to anonymous guest sessions.
    """
    if not x_client_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-Client-Token header.",
        )
    token = _validate_client_token(x_client_token)
    return _get_or_create_anonymous_user(db, hash_client_token(token))


def get_optional_user(
    db: Database[dict[str, Any]] | None = Depends(get_optional_db),
    x_client_token: str | None = Header(default=None, alias="X-Client-Token"),
) -> dict[str, Any] | None:
    """Used by stateless endpoints (/api/trace, /api/evaluate) for optional persistence."""
    if db is None or not x_client_token:
        return None
    token = x_client_token.strip()
    if len(token) < MIN_TOKEN_LENGTH or len(token) > MAX_TOKEN_LENGTH:
        return None
    return _get_or_create_anonymous_user(db, hash_client_token(token))

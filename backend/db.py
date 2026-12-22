from __future__ import annotations

import os
from collections.abc import Generator
from typing import Any

from dotenv import load_dotenv
from fastapi import HTTPException, status
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

load_dotenv()

_client: MongoClient[dict[str, Any]] | None = None
_configured_uri: str | None = None
_configured_db_name: str | None = None
_indexes_ready = False


def get_mongodb_uri() -> str:
    return os.getenv("MONGODB_URI", "").strip()


def get_mongodb_db_name() -> str:
    return os.getenv("MONGODB_DB_NAME", "socratic_trace").strip() or "socratic_trace"


def is_db_configured() -> bool:
    return bool(get_mongodb_uri())


def ensure_indexes(database: Database[dict[str, Any]]) -> None:
    database["users"].create_index(
        "token_hash",
        unique=True,
        partialFilterExpression={"token_hash": {"$type": "string"}},
    )
    database["users"].create_index(
        "email",
        unique=True,
        partialFilterExpression={"email": {"$type": "string"}},
    )
    database["trace_sessions"].create_index(
        [("user_id", ASCENDING), ("updated_at", DESCENDING)]
    )
    database["trace_sessions"].create_index(
        "share_slug",
        unique=True,
        partialFilterExpression={"share_slug": {"$type": "string"}},
    )
    database["probe_turns"].create_index(
        [
            ("session_id", ASCENDING),
            ("code_hash", ASCENDING),
            ("node_id", ASCENDING),
            ("created_at", ASCENDING),
        ]
    )
    database["trace_events"].create_index([("created_at", DESCENDING)])


def get_client() -> MongoClient[dict[str, Any]] | None:
    global _client, _configured_uri, _configured_db_name, _indexes_ready
    uri = get_mongodb_uri()
    db_name = get_mongodb_db_name()
    if not uri:
        return None
    if _client is None or _configured_uri != uri or _configured_db_name != db_name:
        if _client is not None:
            _client.close()
        _client = MongoClient(
            uri,
            tz_aware=True,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
            maxPoolSize=10,
        )
        _configured_uri = uri
        _configured_db_name = db_name
        _indexes_ready = False
    return _client


def get_database() -> Database[dict[str, Any]] | None:
    global _indexes_ready
    client = get_client()
    if client is None:
        return None
    database = client[get_mongodb_db_name()]
    if not _indexes_ready:
        ensure_indexes(database)
        _indexes_ready = True
    return database


def get_db() -> Generator[Database[dict[str, Any]], None, None]:
    if not is_db_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not configured. Set MONGODB_URI in the backend environment.",
        )
    try:
        database = get_database()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"MongoDB unavailable: {type(exc).__name__}: {exc}",
        ) from exc
    if database is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not configured. Set MONGODB_URI in the backend environment.",
        )
    yield database


def get_optional_db() -> Generator[Database[dict[str, Any]] | None, None, None]:
    if not is_db_configured():
        yield None
        return
    try:
        database = get_database()
    except Exception:
        yield None
        return
    yield database


def check_db_connection() -> tuple[bool, str]:
    client = get_client()
    if client is None:
        return False, "MONGODB_URI is not configured"
    try:
        client.admin.command("ping")
        database = get_database()
        if database is None:
            return False, "MongoDB database handle unavailable"
        return True, "ok"
    except Exception as exc:
        return False, f"{type(exc).__name__}: {exc}"

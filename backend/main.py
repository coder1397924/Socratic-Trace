from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pymongo import ASCENDING
from pymongo.database import Database

from auth import get_current_user, get_optional_user
from db import check_db_connection, get_db, get_optional_db, is_db_configured
from detector import analyze_trace
from evaluator import evaluate_socratic_answer
from pseudocode import generate_pseudocode
from sandbox import run_sandboxed_trace
from schemas import (
    DbHealthResponse,
    EvaluateRequest,
    EvaluateResponse,
    ImportSessionsRequest,
    ImportSessionsResponse,
    ProbeTurnOut,
    PseudocodeRequest,
    PseudocodeResponse,
    SessionCreate,
    SessionDetail,
    SessionSummary,
    SessionUpdate,
    SettingsPayload,
    SharedTraceDetail,
    ShareResponse,
    ShareToggleRequest,
    TraceRequest,
    TraceResponse,
)

app = FastAPI(
    title="SocraticTrace API",
    description="Sandboxed Python trace execution, Socratic misconception mapping, and MongoDB persistence.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "https://socratic-trace.vercel.app",
        "https://socratic-trace-coder1357924-4217s-projects.vercel.app",
    ],
    allow_origin_regex=r"https://socratic-trace.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _fnv1a_32_hex(value: str) -> str:
    """Matches frontend hashCodeStr() so code_hash values align cleanly."""
    h = 2166136261
    for ch in value:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return f"{h:x}"


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _ms_to_datetime(ms: int | None) -> datetime:
    if ms is None:
        return _now_utc()
    return datetime.fromtimestamp(ms / 1000.0, tz=timezone.utc)


def _serialize_turn(doc: dict[str, Any]) -> ProbeTurnOut:
    return ProbeTurnOut(
        id=UUID(doc["_id"]),
        session_id=UUID(doc["session_id"]),
        code_hash=doc["code_hash"],
        node_id=doc["node_id"],
        node_title=doc["node_title"],
        line=doc["line"],
        question=doc["question"],
        user_answer=doc["user_answer"],
        verdict=doc["verdict"],
        feedback=doc["feedback"],
        action=doc["action"],
        follow_up_question=doc.get("follow_up_question"),
        fix_hint=doc.get("fix_hint"),
        created_at=doc["created_at"],
    )


def _serialize_session_summary(doc: dict[str, Any]) -> SessionSummary:
    trace_raw = doc.get("trace")
    trace_obj = TraceResponse.model_validate(trace_raw) if trace_raw is not None else None
    return SessionSummary(
        id=UUID(doc["_id"]),
        title=doc["title"],
        language="python",
        code=doc.get("code", ""),
        code_hash=doc.get("code_hash", ""),
        trace=trace_obj,
        hypotheses=doc.get("hypotheses") or {},
        share_slug=doc.get("share_slug"),
        is_shared=bool(doc.get("is_shared", False)),
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


def _serialize_session_detail(
    doc: dict[str, Any], turns: list[dict[str, Any]]
) -> SessionDetail:
    summary = _serialize_session_summary(doc)
    return SessionDetail(
        **summary.model_dump(),
        probe_turns=[_serialize_turn(t) for t in turns],
    )


def _get_owned_session(
    db: Database[dict[str, Any]], user: dict[str, Any], session_id: UUID
) -> dict[str, Any]:
    doc = db["trace_sessions"].find_one(
        {"_id": str(session_id), "user_id": user["_id"]}
    )
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trace session not found.",
        )
    return doc


def _get_or_create_settings(
    db: Database[dict[str, Any]], user: dict[str, Any]
) -> dict[str, Any]:
    col = db["workspace_settings"]
    doc = col.find_one({"_id": user["_id"]})
    if doc is None:
        doc = {
            "_id": user["_id"],
            "strict_redundancy": True,
            "editor_font_size": 14,
            "auto_open_probe_drawer": True,
            "updated_at": _now_utc(),
        }
        col.replace_one({"_id": user["_id"]}, doc, upsert=True)
    return doc


def _serialize_settings(doc: dict[str, Any]) -> SettingsPayload:
    return SettingsPayload(
        strict_redundancy=bool(doc.get("strict_redundancy", True)),
        editor_font_size=doc.get("editor_font_size", 14),
        auto_open_probe_drawer=bool(doc.get("auto_open_probe_drawer", True)),
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/db", response_model=DbHealthResponse)
def health_db() -> DbHealthResponse:
    if not is_db_configured():
        return DbHealthResponse(
            status="unconfigured",
            detail="MONGODB_URI is not configured; backend is running in stateless mode.",
        )
    ok, detail = check_db_connection()
    return DbHealthResponse(status="ok" if ok else "error", detail=detail)


@app.post("/api/trace", response_model=TraceResponse)
def trace_code(
    payload: TraceRequest,
    db: Database[dict[str, Any]] | None = Depends(get_optional_db),
    user: dict[str, Any] | None = Depends(get_optional_user),
) -> TraceResponse:
    sandbox_result = run_sandboxed_trace(
        code=payload.code,
        timeout_seconds=2.0,
        max_steps=500,
    )
    result = analyze_trace(
        code=payload.code,
        language=payload.language,
        sandbox=sandbox_result,
    )

    # Optional persistence when MongoDB is configured and caller sends a valid X-Client-Token
    if db is not None and user is not None:
        code_hash = payload.code_hash or _fnv1a_32_hex(payload.code)
        persisted_session_id: str | None = None
        if payload.session_id is not None:
            sid = str(payload.session_id)
            update_res = db["trace_sessions"].update_one(
                {"_id": sid, "user_id": user["_id"]},
                {
                    "$set": {
                        "code": payload.code,
                        "code_hash": code_hash,
                        "trace": result.model_dump(mode="json"),
                        "updated_at": _now_utc(),
                    }
                },
            )
            if update_res.matched_count > 0:
                persisted_session_id = sid
                # Clear stale probe threads for modified code (matches frontend behavior)
                db["probe_turns"].delete_many(
                    {"session_id": sid, "code_hash": {"$ne": code_hash}}
                )

        error_count = sum(1 for n in result.nodes if n.severity == "error")
        warning_count = sum(1 for n in result.nodes if n.severity == "warning")
        db["trace_events"].insert_one(
            {
                "_id": str(uuid.uuid4()),
                "user_id": user["_id"],
                "session_id": persisted_session_id,
                "status": result.status,
                "node_count": len(result.nodes),
                "error_count": error_count,
                "warning_count": warning_count,
                "created_at": _now_utc(),
            }
        )

    return result


@app.post("/api/pseudocode", response_model=PseudocodeResponse)
def pseudocode_endpoint(payload: PseudocodeRequest) -> PseudocodeResponse:
    return generate_pseudocode(payload.code)


@app.post("/api/evaluate", response_model=EvaluateResponse)
def evaluate_answer(
    payload: EvaluateRequest,
    db: Database[dict[str, Any]] | None = Depends(get_optional_db),
    user: dict[str, Any] | None = Depends(get_optional_user),
) -> EvaluateResponse:
    response = evaluate_socratic_answer(payload)

    if (
        db is not None
        and user is not None
        and payload.session_id is not None
        and payload.node_id
    ):
        sid = str(payload.session_id)
        session_doc = db["trace_sessions"].find_one(
            {"_id": sid, "user_id": user["_id"]}, {"_id": 1}
        )
        if session_doc is not None:
            code_hash = payload.code_hash or _fnv1a_32_hex(payload.code)
            now = _now_utc()
            turn_id = str(uuid.uuid4())
            turn_doc: dict[str, Any] = {
                "_id": turn_id,
                "session_id": sid,
                "code_hash": code_hash,
                "node_id": payload.node_id,
                "node_title": payload.node_title,
                "line": payload.line,
                "question": payload.question,
                "user_answer": payload.user_answer,
                "verdict": response.verdict,
                "feedback": response.feedback,
                "action": response.action,
                "follow_up_question": response.follow_up_question,
                "fix_hint": response.fix_hint,
                "created_at": now,
            }
            db["probe_turns"].insert_one(turn_doc)

            probe_key = f"{sid}:{code_hash}:{payload.node_id}"
            db["trace_sessions"].update_one(
                {"_id": sid, "user_id": user["_id"]},
                {
                    "$set": {
                        f"hypotheses.{probe_key}": payload.user_answer,
                        "updated_at": now,
                    }
                },
            )

            response.turn_id = UUID(turn_id)
            response.created_at = now

    return response


# ── Settings Endpoints ────────────────────────────────────────────────────────


@app.get("/api/settings", response_model=SettingsPayload)
def get_settings(
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> SettingsPayload:
    return _serialize_settings(_get_or_create_settings(db, user))


@app.put("/api/settings", response_model=SettingsPayload)
def update_settings(
    payload: SettingsPayload,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> SettingsPayload:
    doc = {
        "_id": user["_id"],
        "strict_redundancy": payload.strict_redundancy,
        "editor_font_size": payload.editor_font_size,
        "auto_open_probe_drawer": payload.auto_open_probe_drawer,
        "updated_at": _now_utc(),
    }
    db["workspace_settings"].replace_one({"_id": user["_id"]}, doc, upsert=True)
    return _serialize_settings(doc)


# ── Session CRUD Endpoints ────────────────────────────────────────────────────


@app.get("/api/sessions", response_model=list[SessionDetail])
def list_sessions(
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> list[SessionDetail]:
    rows = list(
        db["trace_sessions"]
        .find({"user_id": user["_id"]})
        .sort("created_at", ASCENDING)
    )
    if not rows:
        return []

    session_ids = [r["_id"] for r in rows]
    turns = list(
        db["probe_turns"]
        .find({"session_id": {"$in": session_ids}})
        .sort("created_at", ASCENDING)
    )
    turns_by_session: dict[str, list[dict[str, Any]]] = {sid: [] for sid in session_ids}
    for turn in turns:
        turns_by_session[turn["session_id"]].append(turn)

    return [_serialize_session_detail(r, turns_by_session[r["_id"]]) for r in rows]


@app.post(
    "/api/sessions",
    response_model=SessionDetail,
    status_code=status.HTTP_201_CREATED,
)
def create_session(
    payload: SessionCreate,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> SessionDetail:
    now = _now_utc()
    code_hash = payload.code_hash or _fnv1a_32_hex(payload.code)
    doc: dict[str, Any] = {
        "_id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "title": payload.title.strip(),
        "language": "python",
        "code": payload.code,
        "code_hash": code_hash,
        "trace": payload.trace.model_dump(mode="json") if payload.trace else None,
        "hypotheses": payload.hypotheses or {},
        "is_shared": False,
        "created_at": now,
        "updated_at": now,
    }
    db["trace_sessions"].insert_one(doc)
    return _serialize_session_detail(doc, [])


@app.post("/api/sessions/import", response_model=ImportSessionsResponse)
def import_sessions(
    payload: ImportSessionsRequest,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> ImportSessionsResponse:
    if payload.settings is not None:
        settings_doc = {
            "_id": user["_id"],
            "strict_redundancy": payload.settings.strict_redundancy,
            "editor_font_size": payload.settings.editor_font_size,
            "auto_open_probe_drawer": payload.settings.auto_open_probe_drawer,
            "updated_at": _now_utc(),
        }
        db["workspace_settings"].replace_one(
            {"_id": user["_id"]}, settings_doc, upsert=True
        )

    imported_count = 0
    for item in payload.sessions:
        sid = str(uuid.uuid4())
        created_at = _ms_to_datetime(item.created_at_ms)
        code_hash = item.code_hash or _fnv1a_32_hex(item.code)
        session_doc: dict[str, Any] = {
            "_id": sid,
            "user_id": user["_id"],
            "title": item.title.strip() or "Untitled Trace",
            "language": "python",
            "code": item.code,
            "code_hash": code_hash,
            "trace": item.trace.model_dump(mode="json") if item.trace else None,
            "hypotheses": item.hypotheses or {},
            "is_shared": False,
            "created_at": created_at,
            "updated_at": created_at,
        }
        db["trace_sessions"].insert_one(session_doc)

        if item.probe_turns:
            turn_docs = [
                {
                    "_id": str(uuid.uuid4()),
                    "session_id": sid,
                    "code_hash": t.code_hash,
                    "node_id": t.node_id,
                    "node_title": t.node_title,
                    "line": t.line,
                    "question": t.question,
                    "user_answer": t.user_answer,
                    "verdict": t.verdict,
                    "feedback": t.feedback,
                    "action": t.action,
                    "follow_up_question": t.follow_up_question,
                    "fix_hint": t.fix_hint,
                    "created_at": _ms_to_datetime(t.created_at_ms),
                }
                for t in item.probe_turns
            ]
            db["probe_turns"].insert_many(turn_docs)

        imported_count += 1

    all_details = list_sessions(db=db, user=user)
    settings_out = _serialize_settings(_get_or_create_settings(db, user))
    return ImportSessionsResponse(
        imported_count=imported_count,
        sessions=all_details,
        settings=settings_out,
    )


@app.get("/api/sessions/{session_id}", response_model=SessionDetail)
def get_session(
    session_id: UUID,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> SessionDetail:
    doc = _get_owned_session(db, user, session_id)
    turns = list(
        db["probe_turns"]
        .find({"session_id": doc["_id"]})
        .sort("created_at", ASCENDING)
    )
    return _serialize_session_detail(doc, turns)


@app.patch("/api/sessions/{session_id}", response_model=SessionSummary)
def update_session(
    session_id: UUID,
    payload: SessionUpdate,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> SessionSummary:
    doc = _get_owned_session(db, user, session_id)
    updates: dict[str, Any] = {"updated_at": _now_utc()}

    if payload.title is not None:
        cleaned = payload.title.strip()
        if cleaned:
            updates["title"] = cleaned
    if payload.code is not None:
        updates["code"] = payload.code
        updates["code_hash"] = payload.code_hash or _fnv1a_32_hex(payload.code)
    elif payload.code_hash is not None:
        updates["code_hash"] = payload.code_hash
    if payload.trace is not None:
        updates["trace"] = payload.trace.model_dump(mode="json")
    if payload.hypotheses is not None:
        updates["hypotheses"] = payload.hypotheses

    db["trace_sessions"].update_one({"_id": doc["_id"]}, {"$set": updates})
    doc.update(updates)
    return _serialize_session_summary(doc)


@app.delete("/api/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(
    session_id: UUID,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    doc = _get_owned_session(db, user, session_id)
    db["probe_turns"].delete_many({"session_id": doc["_id"]})
    db["trace_sessions"].delete_one({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.delete("/api/sessions", status_code=status.HTTP_204_NO_CONTENT)
def delete_all_sessions(
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    session_ids = [
        r["_id"]
        for r in db["trace_sessions"].find({"user_id": user["_id"]}, {"_id": 1})
    ]
    if session_ids:
        db["probe_turns"].delete_many({"session_id": {"$in": session_ids}})
        db["trace_sessions"].delete_many({"user_id": user["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.delete(
    "/api/sessions/{session_id}/threads",
    status_code=status.HTTP_204_NO_CONTENT,
)
def clear_session_threads(
    session_id: UUID,
    node_id: str | None = Query(default=None),
    keep_code_hash: str | None = Query(default=None),
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    doc = _get_owned_session(db, user, session_id)
    filt: dict[str, Any] = {"session_id": doc["_id"]}
    if node_id is not None:
        filt["node_id"] = node_id
    if keep_code_hash is not None:
        filt["code_hash"] = {"$ne": keep_code_hash}
    db["probe_turns"].delete_many(filt)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ── Sharing Endpoints ─────────────────────────────────────────────────────────


@app.post("/api/sessions/{session_id}/share", response_model=ShareResponse)
def toggle_share_session(
    session_id: UUID,
    payload: ShareToggleRequest,
    db: Database[dict[str, Any]] = Depends(get_db),
    user: dict[str, Any] = Depends(get_current_user),
) -> ShareResponse:
    doc = _get_owned_session(db, user, session_id)
    share_slug = doc.get("share_slug")
    if payload.is_shared and not share_slug:
        share_slug = secrets.token_urlsafe(9)

    updates: dict[str, Any] = {
        "is_shared": payload.is_shared,
        "updated_at": _now_utc(),
    }
    if share_slug is not None:
        updates["share_slug"] = share_slug
    db["trace_sessions"].update_one(
        {"_id": doc["_id"]},
        {"$set": updates},
    )
    return ShareResponse(
        session_id=UUID(doc["_id"]),
        is_shared=payload.is_shared,
        share_slug=share_slug if payload.is_shared else None,
    )


@app.get("/api/shared/{share_slug}", response_model=SharedTraceDetail)
def get_shared_session(
    share_slug: str,
    db: Database[dict[str, Any]] = Depends(get_db),
) -> SharedTraceDetail:
    doc = db["trace_sessions"].find_one(
        {"share_slug": share_slug, "is_shared": True}
    )
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shared trace not found.",
        )
    trace_raw = doc.get("trace")
    trace_obj = TraceResponse.model_validate(trace_raw) if trace_raw is not None else None
    return SharedTraceDetail(
        title=doc["title"],
        language="python",
        code=doc.get("code", ""),
        trace=trace_obj,
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )

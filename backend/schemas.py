from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class TraceRequest(BaseModel):
    code: str = Field(..., description="Python source code to trace")
    language: Literal["python"] = "python"
    # Optional persistence fields for saved custom sessions
    session_id: UUID | None = None
    code_hash: str | None = None


class Position(BaseModel):
    x: float
    y: float


class TraceNode(BaseModel):
    id: str
    type: Literal["execution", "misconception", "checkpoint"]
    line: int
    label: str
    summary: str
    severity: Literal["success", "warning", "error", "info"]
    position: Position


class TraceEdge(BaseModel):
    id: str
    source: str
    target: str
    animated: bool
    label: str


class GateCheck(BaseModel):
    id: Literal["syntax", "anchors", "budget"]
    label: str
    status: Literal["pass", "warn", "fail"]
    message: str


class TraceResponse(BaseModel):
    trace_id: str
    status: Literal["ok", "error"]
    language: Literal["python"] = "python"
    nodes: list[TraceNode]
    edges: list[TraceEdge]
    gate_checks: list[GateCheck]


class EvaluateHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class EvaluateRequest(BaseModel):
    code: str
    line: int
    node_title: str
    question: str
    user_answer: str
    trace_context: str = ""
    history: list[EvaluateHistoryTurn] = Field(default_factory=list)
    # Optional persistence fields for saved custom sessions
    session_id: UUID | None = None
    code_hash: str | None = None
    node_id: str | None = None


class EvaluateResponse(BaseModel):
    verdict: Literal["correct", "partial", "incorrect"]
    feedback: str
    action: Literal["implement_fix", "follow_up_question"]
    follow_up_question: str | None = None
    fix_hint: str | None = None
    turn_id: UUID | None = None
    created_at: datetime | None = None


# ── Database / Persistence Schemas ────────────────────────────────────────────


class DbHealthResponse(BaseModel):
    status: Literal["ok", "unconfigured", "error"]
    detail: str


class SettingsPayload(BaseModel):
    strict_redundancy: bool = True
    editor_font_size: Literal[12, 14, 16] = 14
    auto_open_probe_drawer: bool = True


class ProbeTurnOut(BaseModel):
    id: UUID
    session_id: UUID
    code_hash: str
    node_id: str
    node_title: str
    line: int
    question: str
    user_answer: str
    verdict: Literal["correct", "partial", "incorrect"]
    feedback: str
    action: Literal["implement_fix", "follow_up_question"]
    follow_up_question: str | None = None
    fix_hint: str | None = None
    created_at: datetime


class SessionCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    code: str = ""
    code_hash: str | None = None
    trace: TraceResponse | None = None
    hypotheses: dict[str, str] = Field(default_factory=dict)


class SessionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    code: str | None = None
    code_hash: str | None = None
    trace: TraceResponse | None = None
    hypotheses: dict[str, str] | None = None


class SessionSummary(BaseModel):
    id: UUID
    title: str
    language: Literal["python"] = "python"
    code: str
    code_hash: str
    trace: TraceResponse | None = None
    hypotheses: dict[str, str] = Field(default_factory=dict)
    share_slug: str | None = None
    is_shared: bool = False
    created_at: datetime
    updated_at: datetime


class SessionDetail(SessionSummary):
    probe_turns: list[ProbeTurnOut] = Field(default_factory=list)


class ImportProbeTurnItem(BaseModel):
    node_id: str
    code_hash: str
    node_title: str = "Probe"
    line: int = 1
    question: str = ""
    user_answer: str
    verdict: Literal["correct", "partial", "incorrect"]
    feedback: str
    action: Literal["implement_fix", "follow_up_question"]
    follow_up_question: str | None = None
    fix_hint: str | None = None
    created_at_ms: int | None = None


class ImportSessionItem(BaseModel):
    client_id: str | None = None
    title: str = Field(..., min_length=1, max_length=200)
    code: str = ""
    code_hash: str | None = None
    trace: TraceResponse | None = None
    hypotheses: dict[str, str] = Field(default_factory=dict)
    created_at_ms: int | None = None
    probe_turns: list[ImportProbeTurnItem] = Field(default_factory=list)


class ImportSessionsRequest(BaseModel):
    sessions: list[ImportSessionItem] = Field(default_factory=list)
    settings: SettingsPayload | None = None


class ImportSessionsResponse(BaseModel):
    imported_count: int
    sessions: list[SessionDetail]
    settings: SettingsPayload


class ShareToggleRequest(BaseModel):
    is_shared: bool = True


class ShareResponse(BaseModel):
    session_id: UUID
    is_shared: bool
    share_slug: str | None = None


class SharedTraceDetail(BaseModel):
    title: str
    language: Literal["python"] = "python"
    code: str
    trace: TraceResponse | None = None
    created_at: datetime
    updated_at: datetime


# ── Pseudocode Translator Schemas ─────────────────────────────────────────────


class PseudocodeRequest(BaseModel):
    code: str = Field(..., description="Python source code to translate into pseudocode")
    language: Literal["python"] = "python"


class PseudocodeStep(BaseModel):
    line: int
    indent: int = 0
    text: str


class PseudocodeResponse(BaseModel):
    status: Literal["ok", "error"]
    source: Literal["llm", "ast"]
    summary: str
    steps: list[PseudocodeStep]
    plain_text: str

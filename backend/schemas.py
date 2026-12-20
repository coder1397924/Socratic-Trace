from typing import Literal
from pydantic import BaseModel, Field


class TraceRequest(BaseModel):
    code: str = Field(..., description="Python source code to trace")
    language: Literal["python"] = "python"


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


class EvaluateResponse(BaseModel):
    verdict: Literal["correct", "partial", "incorrect"]
    feedback: str
    action: Literal["implement_fix", "follow_up_question"]
    follow_up_question: str | None = None
    fix_hint: str | None = None

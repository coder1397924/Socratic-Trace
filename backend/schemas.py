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

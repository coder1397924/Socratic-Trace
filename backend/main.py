from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from detector import analyze_trace
from evaluator import evaluate_socratic_answer
from sandbox import run_sandboxed_trace
from schemas import EvaluateRequest, EvaluateResponse, TraceRequest, TraceResponse

app = FastAPI(
    title="SocraticTrace API",
    description="Sandboxed Python trace execution and Socratic misconception mapping.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://socratic-trace.vercel.app",
        "https://socratic-trace-coder1357924-4217s-projects.vercel.app",
    ],
    allow_origin_regex=r"https://socratic-trace.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/trace", response_model=TraceResponse)
def trace_code(payload: TraceRequest) -> TraceResponse:
    sandbox_result = run_sandboxed_trace(
        code=payload.code,
        timeout_seconds=2.0,
        max_steps=500,
    )
    return analyze_trace(
        code=payload.code,
        language=payload.language,
        sandbox=sandbox_result,
    )


@app.post("/api/evaluate", response_model=EvaluateResponse)
def evaluate_answer(payload: EvaluateRequest) -> EvaluateResponse:
    return evaluate_socratic_answer(payload)

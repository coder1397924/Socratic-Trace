from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any

from schemas import EvaluateRequest, EvaluateResponse

SYSTEM_PROMPT = """You are SocraticTrace, a strict Anti-Spoiler Python debugging tutor.
Evaluate the student's hypothesis about a specific line and misconception in their Python code.

HARD RULES:
1. NEVER give away the complete solution code, corrected line, or a copy-paste patch on a wrong or partial answer.
2. If verdict is "incorrect" or "partial": set action to "follow_up_question", give short encouraging feedback explaining what is missing or inaccurate in their reasoning, and ask one targeted follow_up_question guiding them to the variable state or Python rule. Set fix_hint to null.
3. If verdict is "correct": set action to "implement_fix", praise briefly in feedback, set follow_up_question to null, and provide a brief fix_hint instructing them to implement the change in the editor and re-run Analyze to verify (still without dumping a full solution block).

Respond ONLY with valid JSON matching this exact schema:
{
  "verdict": "correct" | "partial" | "incorrect",
  "feedback": "string",
  "action": "implement_fix" | "follow_up_question",
  "follow_up_question": "string or null",
  "fix_hint": "string or null"
}"""


def _build_user_prompt(req: EvaluateRequest) -> str:
    history_text = ""
    if req.history:
        turns = "\n".join(f"{t.role.upper()}: {t.content}" for t in req.history[-6:])
        history_text = f"\nPrior Q&A History:\n{turns}\n"

    return (
        f"Node Title: {req.node_title}\n"
        f"Flagged Line: {req.line}\n"
        f"Diagnostic Question: {req.question}\n"
        f"Trace Context: {req.trace_context or 'N/A'}\n"
        f"{history_text}"
        f"\nStudent Code:\n```python\n{req.code}\n```\n\n"
        f"Student's Latest Answer: {req.user_answer}"
    )


def _normalize_payload(data: dict[str, Any]) -> EvaluateResponse:
    verdict = data.get("verdict", "partial")
    if verdict not in {"correct", "partial", "incorrect"}:
        verdict = "partial"

    action = "implement_fix" if verdict == "correct" else "follow_up_question"
    feedback = str(data.get("feedback") or "Good effort—let's check the variable state carefully.").strip()
    follow_up = data.get("follow_up_question")
    fix_hint = data.get("fix_hint")

    if verdict == "correct":
        follow_up = None
        if not fix_hint:
            fix_hint = "Apply your fix in the editor on this line, then click Analyze to verify."
    else:
        fix_hint = None
        if not follow_up:
            follow_up = "What value does each variable hold right before this line executes?"

    return EvaluateResponse(
        verdict=verdict,
        feedback=feedback,
        action=action,
        follow_up_question=str(follow_up) if follow_up else None,
        fix_hint=str(fix_hint) if fix_hint else None,
    )


def _call_groq(req: EvaluateRequest, api_key: str) -> EvaluateResponse:
    payload = {
        "model": "openai/gpt-oss-20b",
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": _build_user_prompt(req)},
        ],
    }
    body = json.dumps(payload).encode("utf-8")
    http_req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "SocraticTrace/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(http_req, timeout=20) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    content = raw["choices"][0]["message"]["content"]
    return _normalize_payload(json.loads(content))


def _call_gemini(req: EvaluateRequest, api_key: str) -> EvaluateResponse:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={api_key}"
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": _build_user_prompt(req)}]}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }
    body = json.dumps(payload).encode("utf-8")
    http_req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(http_req, timeout=20) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    text = raw["candidates"][0]["content"]["parts"][0]["text"]
    return _normalize_payload(json.loads(text))


def _heuristic_fallback(req: EvaluateRequest) -> EvaluateResponse:
    """Offline/no-key fallback so /api/evaluate remains responsive during local dev."""
    ans = req.user_answer.lower()
    title = req.node_title.lower()

    positive_signals = (
        ("stall" in title and ("mid + 1" in ans or "increment" in ans or "infinite" in ans or "doesn't change" in ans or "same" in ans))
        or ("built-in" in title and ("list_" in ans or "variable" in ans or "shadow" in ans or "type" in ans or "class" in ans))
        or ("unused" in title and ("remove" in ans or "delete" in ans or "never" in ans or "not used" in ans))
        or ("syntax" in title and ("colon" in ans or ":" in ans or "indent" in ans))
        or ("restricted" in title and ("remove" in ans or "without" in ans or "standard" in ans or "loop" in ans))
        or ("redundant" in title or "no-op" in title) and ("remove" in ans or "nothing" in ans or "already" in ans or "unnecessary" in ans)
    )

    if positive_signals:
        return EvaluateResponse(
            verdict="correct",
            feedback=f"Spot on! Your reasoning about line {req.line} addresses the core issue.",
            action="implement_fix",
            follow_up_question=None,
            fix_hint=f"Update line {req.line} in the editor based on your insight, then click Analyze to verify.",
        )

    if len(req.user_answer.strip()) < 12:
        return EvaluateResponse(
            verdict="incorrect",
            feedback="Your answer is a bit too brief to verify your mental model of what Python executes here.",
            action="follow_up_question",
            follow_up_question=f"At line {req.line}, what specific value or behavior changes if you trace one iteration step by step?",
            fix_hint=None,
        )

    return EvaluateResponse(
        verdict="partial",
        feedback=f"You're on the right track around line {req.line}, though one detail still needs sharpening.",
        action="follow_up_question",
        follow_up_question=f"Re-read the variables and expression on line {req.line}: what does Python actually evaluate vs. what you intended?",
        fix_hint=None,
    )


def evaluate_socratic_answer(req: EvaluateRequest) -> EvaluateResponse:
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if groq_key:
        try:
            return _call_groq(req, groq_key)
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            print(f"[evaluator] Groq HTTPError {e.code}: {err_body}", flush=True)
        except Exception as e:
            print(f"[evaluator] Groq error: {type(e).__name__}: {e}", flush=True)
    else:
        print("[evaluator] GROQ_API_KEY is empty or missing", flush=True)

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        try:
            return _call_gemini(req, gemini_key)
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            print(f"[evaluator] Gemini HTTPError {e.code}: {err_body}", flush=True)
        except Exception as e:
            print(f"[evaluator] Gemini error: {type(e).__name__}: {e}", flush=True)
    else:
        print("[evaluator] GEMINI_API_KEY is empty or missing", flush=True)

    return _heuristic_fallback(req)

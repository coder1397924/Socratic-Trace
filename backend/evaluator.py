from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from typing import Any

from schemas import EvaluateRequest, EvaluateResponse

SYSTEM_PROMPT = """You are SocraticTrace, a strict Anti-Spoiler Python debugging tutor.
Evaluate the student's hypothesis about a specific line and misconception in their Python code.

HARD RULES:
1. NEVER give away the complete solution code, corrected line, or a copy-paste patch on a wrong or partial answer.
2. NEVER repeat a follow-up question that was already asked in Prior Q&A History. Build directly on the student's latest reply and narrow the question step by step.
3. If verdict is "incorrect" or "partial": set action to "follow_up_question", give short encouraging feedback explaining what is right vs. what is still missing, and ask ONE specific follow_up_question anchored to the exact variables/expression on that line. Set fix_hint to null.
4. If verdict is "correct": set action to "implement_fix", praise briefly in feedback, set follow_up_question to null, and provide a brief fix_hint instructing them to implement the change in the editor and re-run Analyze to verify (still without dumping a full solution block).

Respond ONLY with valid JSON matching this exact schema:
{
  "verdict": "correct" | "partial" | "incorrect",
  "feedback": "string",
  "action": "implement_fix" | "follow_up_question",
  "follow_up_question": "string or null",
  "fix_hint": "string or null"
}"""


def _get_source_line(code: str, line_no: int) -> str:
    lines = code.splitlines()
    if 1 <= line_no <= len(lines):
        return lines[line_no - 1].strip()
    return ""


def _asked_questions(req: EvaluateRequest) -> list[str]:
    return [
        t.content.strip()
        for t in req.history
        if t.role == "assistant" and t.content.strip()
    ]


def _normalize_question(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip().lower()).rstrip("?.!")


def _pick_unasked(candidates: list[str], req: EvaluateRequest) -> str:
    asked = {_normalize_question(q) for q in _asked_questions(req)}
    for candidate in candidates:
        if _normalize_question(candidate) not in asked:
            return candidate
    turn_num = sum(1 for t in req.history if t.role == "user") + 1
    return (
        f"Attempt #{turn_num} on line {req.line}: in your own words, trace what value "
        f"changes before and after line {req.line} executes for one concrete input."
    )


def _category_follow_ups(req: EvaluateRequest) -> list[str]:
    title = req.node_title.lower()
    src = _get_source_line(req.code, req.line)
    line_ref = f"`{src}` on line {req.line}" if src else f"line {req.line}"

    if any(k in title for k in ("stall", "infinite loop", "loop condition")):
        return [
            f"Look closely at {line_ref}: if the loop starts with two adjacent bounds (for example `lo = 0, hi = 1`), what value does the midpoint compute and do the bounds actually shrink after this line runs?",
            f"Which variable controls when the loop on line {req.line} can terminate, and why can this branch leave that variable equal to a value it already held?",
            f"When the condition checks a midpoint that didn't match the target, should the updated boundary include that midpoint again or move strictly past it?",
        ]

    if any(k in title for k in ("built-in", "builtin", "shadow", "returned instead")):
        return [
            f"Check what name is being assigned or returned in {line_ref}: does Python treat that identifier as your local variable or as a built-in type?",
            f"If your code never assigns a value to that name before returning it on line {req.line}, what object (`<class ...>`) does Python actually hand back?",
            f"How could you name your result variable so it stops colliding with Python's built-in type name on line {req.line}?",
        ]

    if "duplicate import" in title:
        return [
            f"Look earlier in the file above {line_ref}: where is that same module or name already imported?",
            f"Does importing the same module a second time on line {req.line} give your program any new behavior or name binding?",
            f"Which import line should stay, and what happens to the rest of the file if line {req.line} is removed?",
        ]

    if "unused import" in title:
        return [
            f"Scan the code below {line_ref}: does any expression actually read the imported name from line {req.line}?",
            f"Does keeping an unreferenced import on line {req.line} affect runtime output, or is it just dead setup?",
            f"If you remove line {req.line} and re-run Analyze, would any line below raise a `NameError`?",
        ]

    if "self-assignment" in title:
        return [
            f"Compare the left-hand side and right-hand side of {line_ref}: what value does the variable hold before this line vs. after it?",
            f"Can reassigning a variable directly to itself ever change program state on line {req.line}?",
            f"What happens to the rest of your function if {line_ref} is removed completely?",
        ]

    if any(k in title for k in ("unused param", "unused local", "unused variable")):
        return [
            f"Trace where the variable from {line_ref} is read after this line—is its value ever used in a calculation, condition, or `return`?",
            f"Was that name meant to be used later in the function, or is it leftover from an earlier draft?",
            f"If it truly isn't needed on line {req.line}, what clean change removes the dead binding without affecting behavior?",
        ]

    if any(k in title for k in ("unreachable", "never reached")):
        return [
            f"Look at the control-flow lines immediately above {line_ref}: what statement exits the function or jumps out of the block before line {req.line} can execute?",
            f"Under any possible input, can Python's instruction pointer ever reach line {req.line} as currently placed?",
            f"Should line {req.line} be removed as dead code, or should it run before the exiting statement above it?",
        ]

    if any(k in title for k in ("constant condition", "duplicate branch", "redundant bool", "double negation", "no-op", "redundant 'pass'")):
        return [
            f"Evaluate the condition or statement in {line_ref} for a couple of sample inputs: can it ever produce a different outcome?",
            f"If you compare {line_ref} against the surrounding branch/expression, what part of it is doing zero real work?",
            f"How does the behavior change if that redundant check or empty branch on line {req.line} is simplified away?",
        ]

    if "restricted" in title:
        return [
            f"Why might the sandbox block the import or call in {line_ref}, and what task were you trying to accomplish with it?",
            f"Could you achieve the same result using plain Python logic or built-in operations without that import on line {req.line}?",
            f"Which part of your algorithm actually needs the restricted feature on line {req.line}?",
        ]

    if any(k in title for k in ("syntax", "indent")):
        return [
            f"Read {line_ref} character by character from left to right: is a delimiter (`:`, `)`, `]`, quote) or indentation level out of place?",
            f"Compare the indentation and punctuation of line {req.line} with the line directly above it—what does Python's parser expect here?",
            f"If you read just the block header around line {req.line}, where does the statement structure break?",
        ]

    return [
        f"Look closely at {line_ref}: what exact values do the variables hold right before this line executes?",
        f"Pick one small input and trace step by step into line {req.line}—where does Python's actual behavior diverge from what you expected?",
        f"What specific rule or condition on line {req.line} would make the difference between the current result and the intended one?",
    ]


def _build_user_prompt(req: EvaluateRequest) -> str:
    history_text = ""
    if req.history:
        turns = "\n".join(f"{t.role.upper()}: {t.content}" for t in req.history[-8:])
        asked = _asked_questions(req)
        no_repeat = ""
        if asked:
            no_repeat = "\nDo NOT repeat these questions already asked:\n" + "\n".join(
                f"- {q}" for q in asked[-4:]
            )
        history_text = f"\nPrior Q&A History:\n{turns}\n{no_repeat}\n"

    src_line = _get_source_line(req.code, req.line)
    line_block = f"Flagged Source Line: {src_line}\n" if src_line else ""

    return (
        f"Node Title: {req.node_title}\n"
        f"Flagged Line: {req.line}\n"
        f"{line_block}"
        f"Diagnostic Question: {req.question}\n"
        f"Trace Context: {req.trace_context or 'N/A'}\n"
        f"{history_text}"
        f"\nStudent Code:\n```python\n{req.code}\n```\n\n"
        f"Student's Latest Answer: {req.user_answer}"
    )


def _normalize_payload(data: dict[str, Any], req: EvaluateRequest) -> EvaluateResponse:
    verdict = data.get("verdict", "partial")
    if verdict not in {"correct", "partial", "incorrect"}:
        verdict = "partial"

    action = "implement_fix" if verdict == "correct" else "follow_up_question"
    feedback = str(
        data.get("feedback") or "Good effort—let's check the variable state carefully."
    ).strip()
    follow_up = data.get("follow_up_question")
    fix_hint = data.get("fix_hint")

    if verdict == "correct":
        follow_up = None
        if not fix_hint:
            fix_hint = (
                f"Apply your fix in the editor on line {req.line}, "
                "then click Analyze to verify."
            )
    else:
        fix_hint = None
        asked = {_normalize_question(q) for q in _asked_questions(req)}
        follow_up_str = str(follow_up).strip() if follow_up else ""
        if not follow_up_str or _normalize_question(follow_up_str) in asked:
            follow_up_str = _pick_unasked(_category_follow_ups(req), req)
        follow_up = follow_up_str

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
    return _normalize_payload(json.loads(content), req)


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
    return _normalize_payload(json.loads(text), req)


def _matches_correct_reasoning(title: str, ans: str) -> bool:
    if any(k in title for k in ("stall", "infinite loop", "loop condition")):
        return any(
            k in ans
            for k in (
                "mid + 1",
                "mid+1",
                "mid - 1",
                "mid-1",
                "increment",
                "decrement",
                "advance",
                "move past",
                "exclude mid",
                "shrink",
                "doesn't advance",
                "doesnt advance",
                "doesn't move",
                "doesn't change",
                "does not change",
                "does not advance",
                "never changes",
                "stays the same",
                "same value",
                "stuck",
                "infinite",
                "never ends",
                "won't terminate",
                "never terminates",
            )
        )

    if any(k in title for k in ("built-in", "builtin", "shadow", "returned instead")):
        return any(
            k in ans
            for k in (
                "built-in",
                "builtin",
                "shadow",
                "type",
                "class",
                "rename",
                "different name",
                "overwrite",
                "list_",
                "dict_",
                "set_",
                "str_",
                "tuple_",
            )
        )

    if any(k in title for k in ("unused import", "duplicate import")):
        return any(
            k in ans
            for k in (
                "remove",
                "delete",
                "unused",
                "not used",
                "never used",
                "already imported",
                "duplicate",
                "twice",
                "drop",
            )
        )

    if "self-assignment" in title:
        return any(
            k in ans
            for k in (
                "remove",
                "delete",
                "nothing",
                "no effect",
                "redundant",
                "itself",
                "same value",
                "useless",
                "no-op",
                "unnecessary",
            )
        )

    if any(k in title for k in ("unused param", "unused local", "unused variable")):
        return any(
            k in ans
            for k in (
                "remove",
                "delete",
                "unused",
                "never read",
                "not read",
                "never used",
                "not used",
                "dead",
                "underscore",
                "use it",
            )
        )

    if any(k in title for k in ("unreachable", "never reached")):
        return any(
            k in ans
            for k in (
                "after return",
                "never runs",
                "never reached",
                "unreachable",
                "dead",
                "move before",
                "above return",
                "before return",
                "remove",
                "delete",
                "already returned",
                "exits",
            )
        )

    if any(
        k in title
        for k in (
            "constant condition",
            "duplicate branch",
            "redundant bool",
            "double negation",
            "no-op",
            "redundant 'pass'",
            "redundant",
        )
    ):
        return any(
            k in ans
            for k in (
                "always true",
                "always false",
                "redundant",
                "duplicate",
                "same condition",
                "simplify",
                "remove",
                "delete",
                "nothing",
                "no effect",
                "already",
                "unnecessary",
                "cancel",
                "empty",
            )
        )

    if "restricted" in title:
        return any(
            k in ans
            for k in ("remove", "without", "sandbox", "blocked", "standard", "loop", "built-in")
        )

    if any(k in title for k in ("syntax", "indent")):
        return any(k in ans for k in ("colon", ":", "indent", "parenthes", "bracket", "quote", "comma"))

    return any(
        k in ans
        for k in ("remove", "delete", "rename", "condition", "boundary", "base case", "return")
    )


def _heuristic_fallback(req: EvaluateRequest) -> EvaluateResponse:
    """Offline/no-key progressive Socratic fallback with non-repeating follow-ups."""
    ans = req.user_answer.strip().lower()
    title = req.node_title.lower()
    turn_idx = sum(1 for t in req.history if t.role == "user")
    src_line = _get_source_line(req.code, req.line)
    follow_ups = _category_follow_ups(req)

    if _matches_correct_reasoning(title, ans):
        return EvaluateResponse(
            verdict="correct",
            feedback=f"Spot on! Your reasoning about line {req.line} addresses the core issue.",
            action="implement_fix",
            follow_up_question=None,
            fix_hint=f"Update line {req.line} in the editor based on your insight, then click Analyze to verify.",
        )

    # Handle uncertainty naturally instead of echoing phrases like "still confused"
    is_uncertain = any(
        phrase in ans
        for phrase in (
            "don't know",
            "dont know",
            "do not know",
            "not sure",
            "unsure",
            "idk",
            "no idea",
            "confused",
            "lost",
            "stuck",
            "help",
            "hint",
            "clueless",
            "?",
        )
    )
    if is_uncertain and len(ans) < 40:
        feedback = (
            f"No worries—let's break line {req.line} down into a smaller step together."
            if not src_line
            else f"No worries—let's inspect `{src_line}` on line {req.line} one small step at a time."
        )
        return EvaluateResponse(
            verdict="partial",
            feedback=feedback,
            action="follow_up_question",
            follow_up_question=_pick_unasked(follow_ups, req),
            fix_hint=None,
        )

    # Only flag "too brief" on the very first attempt, never on short follow-up replies
    if turn_idx == 0 and len(ans) < 8:
        return EvaluateResponse(
            verdict="incorrect",
            feedback="Your initial answer is a bit too brief to check your mental model of what Python executes here.",
            action="follow_up_question",
            follow_up_question=_pick_unasked(follow_ups, req),
            fix_hint=None,
        )

    # Acknowledge short contextual replies on follow-up turns directly
    if turn_idx > 0 and len(ans) <= 24:
        feedback = (
            f"Good—you're pointing at `{req.user_answer.strip()}` on line {req.line}. "
            "Connect that to what changes (or stays the same) when Python runs it."
        )
    elif src_line:
        feedback = (
            f"You're on the right track looking at `{src_line}` (line {req.line}), "
            "but let's sharpen what Python actually evaluates here."
        )
    else:
        feedback = (
            f"You're on the right track around line {req.line}, though one detail still needs sharpening."
        )

    return EvaluateResponse(
        verdict="partial",
        feedback=feedback,
        action="follow_up_question",
        follow_up_question=_pick_unasked(follow_ups, req),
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

from __future__ import annotations

import ast
import json
import os
import urllib.error
import urllib.request
from typing import Any

from schemas import PseudocodeResponse, PseudocodeStep

SYSTEM_PROMPT = """You are SocraticTrace's faithful Python-to-Pseudocode translator.
Convert the student's Python code into clear, beginner-friendly, line-anchored pseudocode.

HARD ANTI-SPOILER RULES:
1. Describe ONLY what the student's CURRENT code ACTUALLY does step by step.
2. NEVER fix bugs, NEVER hint at the solution, and NEVER substitute corrected logic.
   - Example: if the code writes `lo = mid`, say "SET lo TO mid" (do NOT say "mid + 1" or "bug here").
   - Example: if the code writes `return list` (shadowing built-in `list`), say "RETURN the built-in name list".
3. Keep each step concise, plain English, and anchored to its 1-based source line number and nesting indent (0, 1, 2, ...).

Respond ONLY with valid JSON matching this exact schema:
{
  "summary": "1-2 sentence neutral overview of what the current code does",
  "steps": [
    { "line": 1, "indent": 0, "text": "DEFINE function ..." }
  ]
}"""


def _expr(node: ast.AST | None) -> str:
    if node is None:
        return "nothing"
    if isinstance(node, ast.Constant):
        if isinstance(node.value, str):
            return repr(node.value)
        return str(node.value)
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.BinOp):
        op_map: dict[type[ast.operator], str] = {
            ast.Add: "+",
            ast.Sub: "-",
            ast.Mult: "*",
            ast.Div: "/",
            ast.FloorDiv: "integer-divided by",
            ast.Mod: "mod",
            ast.Pow: "to the power of",
            ast.BitAnd: "&",
            ast.BitOr: "|",
            ast.BitXor: "^",
            ast.LShift: "<<",
            ast.RShift: ">>",
        }
        op = op_map.get(type(node.op), type(node.op).__name__)
        return f"{_expr(node.left)} {op} {_expr(node.right)}"
    if isinstance(node, ast.UnaryOp):
        if isinstance(node.op, ast.Not):
            return f"NOT ({_expr(node.operand)})"
        if isinstance(node.op, ast.USub):
            return f"-{_expr(node.operand)}"
        if isinstance(node.op, ast.UAdd):
            return f"+{_expr(node.operand)}"
        return f"{type(node.op).__name__} {_expr(node.operand)}"
    if isinstance(node, ast.BoolOp):
        joiner = " AND " if isinstance(node.op, ast.And) else " OR "
        return joiner.join(_expr(v) for v in node.values)
    if isinstance(node, ast.Compare):
        op_map_cmp: dict[type[ast.cmpop], str] = {
            ast.Eq: "equals",
            ast.NotEq: "does not equal",
            ast.Lt: "<",
            ast.LtE: "<=",
            ast.Gt: ">",
            ast.GtE: ">=",
            ast.Is: "is",
            ast.IsNot: "is not",
            ast.In: "is in",
            ast.NotIn: "is not in",
        }
        parts = [_expr(node.left)]
        for op, comp in zip(node.ops, node.comparators):
            parts.append(op_map_cmp.get(type(op), type(op).__name__))
            parts.append(_expr(comp))
        return " ".join(parts)
    if isinstance(node, ast.Call):
        fn = _expr(node.func)
        args = [_expr(a) for a in node.args] + [
            f"{kw.arg}={_expr(kw.value)}" for kw in node.keywords if kw.arg
        ]
        return f"call {fn}({', '.join(args)})"
    if isinstance(node, ast.Subscript):
        return f"{_expr(node.value)}[{_expr(node.slice)}]"
    if isinstance(node, ast.Attribute):
        return f"{_expr(node.value)}.{node.attr}"
    if isinstance(node, ast.List):
        return f"list [{', '.join(_expr(e) for e in node.elts)}]"
    if isinstance(node, ast.Tuple):
        return f"({', '.join(_expr(e) for e in node.elts)})"
    if isinstance(node, ast.Set):
        return f"set {{{', '.join(_expr(e) for e in node.elts)}}}"
    if isinstance(node, ast.Dict):
        pairs = [
            f"{_expr(k)}: {_expr(v)}" for k, v in zip(node.keys, node.values)
        ]
        return f"dict {{{', '.join(pairs)}}}"
    if isinstance(node, ast.IfExp):
        return f"{_expr(node.body)} IF {_expr(node.test)} ELSE {_expr(node.orelse)}"
    try:
        return ast.unparse(node)
    except Exception:
        return "<expression>"


def _aug_op_text(op: ast.operator) -> str:
    return {
        ast.Add: "INCREASE",
        ast.Sub: "DECREASE",
        ast.Mult: "MULTIPLY",
        ast.Div: "DIVIDE",
        ast.FloorDiv: "FLOOR-DIVIDE",
        ast.Mod: "MOD",
        ast.Pow: "RAISE",
    }.get(type(op), "UPDATE")


def _walk_body(stmts: list[ast.stmt], indent: int, steps: list[PseudocodeStep]) -> None:
    for stmt in stmts:
        line = getattr(stmt, "lineno", 1)

        if isinstance(stmt, ast.Import):
            names = ", ".join(
                f"{a.name} as {a.asname}" if a.asname else a.name for a in stmt.names
            )
            steps.append(PseudocodeStep(line=line, indent=indent, text=f"IMPORT module {names}"))

        elif isinstance(stmt, ast.ImportFrom):
            mod = stmt.module or ""
            names = ", ".join(
                f"{a.name} as {a.asname}" if a.asname else a.name for a in stmt.names
            )
            steps.append(
                PseudocodeStep(line=line, indent=indent, text=f"FROM {mod} IMPORT {names}")
            )

        elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            params = [a.arg for a in stmt.args.args]
            if stmt.args.vararg:
                params.append(f"*{stmt.args.vararg.arg}")
            if stmt.args.kwarg:
                params.append(f"**{stmt.args.kwarg.arg}")
            kind = "ASYNC FUNCTION" if isinstance(stmt, ast.AsyncFunctionDef) else "FUNCTION"
            steps.append(
                PseudocodeStep(
                    line=line,
                    indent=indent,
                    text=f"DEFINE {kind} {stmt.name}({', '.join(params)}):",
                )
            )
            _walk_body(stmt.body, indent + 1, steps)

        elif isinstance(stmt, ast.ClassDef):
            bases = f" ({', '.join(_expr(b) for b in stmt.bases)})" if stmt.bases else ""
            steps.append(
                PseudocodeStep(
                    line=line, indent=indent, text=f"DEFINE CLASS {stmt.name}{bases}:"
                )
            )
            _walk_body(stmt.body, indent + 1, steps)

        elif isinstance(stmt, ast.Assign):
            targets = ", ".join(_expr(t) for t in stmt.targets)
            steps.append(
                PseudocodeStep(
                    line=line,
                    indent=indent,
                    text=f"SET {targets} TO {_expr(stmt.value)}",
                )
            )

        elif isinstance(stmt, ast.AnnAssign):
            target = _expr(stmt.target)
            if stmt.value is not None:
                steps.append(
                    PseudocodeStep(
                        line=line,
                        indent=indent,
                        text=f"SET {target} TO {_expr(stmt.value)}",
                    )
                )
            else:
                steps.append(
                    PseudocodeStep(
                        line=line,
                        indent=indent,
                        text=f"DECLARE {target} as {_expr(stmt.annotation)}",
                    )
                )

        elif isinstance(stmt, ast.AugAssign):
            verb = _aug_op_text(stmt.op)
            steps.append(
                PseudocodeStep(
                    line=line,
                    indent=indent,
                    text=f"{verb} {_expr(stmt.target)} BY {_expr(stmt.value)}",
                )
            )

        elif isinstance(stmt, ast.If):
            steps.append(
                PseudocodeStep(
                    line=line, indent=indent, text=f"IF {_expr(stmt.test)} THEN:"
                )
            )
            _walk_body(stmt.body, indent + 1, steps)
            orelse = stmt.orelse
            while len(orelse) == 1 and isinstance(orelse[0], ast.If):
                elif_node = orelse[0]
                steps.append(
                    PseudocodeStep(
                        line=elif_node.lineno,
                        indent=indent,
                        text=f"ELSE IF {_expr(elif_node.test)} THEN:",
                    )
                )
                _walk_body(elif_node.body, indent + 1, steps)
                orelse = elif_node.orelse
            if orelse:
                else_line = max(1, orelse[0].lineno - 1)
                steps.append(
                    PseudocodeStep(
                        line=else_line, indent=indent, text="ELSE:"
                    )
                )
                _walk_body(orelse, indent + 1, steps)

        elif isinstance(stmt, ast.While):
            steps.append(
                PseudocodeStep(
                    line=line,
                    indent=indent,
                    text=f"REPEAT WHILE {_expr(stmt.test)}:",
                )
            )
            _walk_body(stmt.body, indent + 1, steps)
            if stmt.orelse:
                steps.append(
                    PseudocodeStep(
                        line=stmt.orelse[0].lineno,
                        indent=indent,
                        text="WHEN LOOP ENDS NORMALLY:",
                    )
                )
                _walk_body(stmt.orelse, indent + 1, steps)

        elif isinstance(stmt, (ast.For, ast.AsyncFor)):
            steps.append(
                PseudocodeStep(
                    line=line,
                    indent=indent,
                    text=f"FOR EACH {_expr(stmt.target)} IN {_expr(stmt.iter)}:",
                )
            )
            _walk_body(stmt.body, indent + 1, steps)
            if stmt.orelse:
                steps.append(
                    PseudocodeStep(
                        line=stmt.orelse[0].lineno,
                        indent=indent,
                        text="WHEN LOOP ENDS NORMALLY:",
                    )
                )
                _walk_body(stmt.orelse, indent + 1, steps)

        elif isinstance(stmt, ast.Return):
            val = _expr(stmt.value) if stmt.value is not None else "nothing (None)"
            steps.append(
                PseudocodeStep(line=line, indent=indent, text=f"RETURN {val}")
            )

        elif isinstance(stmt, ast.Break):
            steps.append(PseudocodeStep(line=line, indent=indent, text="EXIT LOOP (break)"))

        elif isinstance(stmt, ast.Continue):
            steps.append(
                PseudocodeStep(line=line, indent=indent, text="SKIP TO NEXT ITERATION (continue)")
            )

        elif isinstance(stmt, ast.Pass):
            steps.append(PseudocodeStep(line=line, indent=indent, text="DO NOTHING (pass)"))

        elif isinstance(stmt, ast.Raise):
            exc = _expr(stmt.exc) if stmt.exc is not None else "current error"
            steps.append(PseudocodeStep(line=line, indent=indent, text=f"RAISE ERROR {exc}"))

        elif isinstance(stmt, ast.Assert):
            steps.append(
                PseudocodeStep(line=line, indent=indent, text=f"CHECK THAT {_expr(stmt.test)}")
            )

        elif isinstance(stmt, ast.Try):
            steps.append(PseudocodeStep(line=line, indent=indent, text="TRY:"))
            _walk_body(stmt.body, indent + 1, steps)
            for handler in stmt.handlers:
                exc_name = _expr(handler.type) if handler.type else "any error"
                alias = f" as {handler.name}" if handler.name else ""
                steps.append(
                    PseudocodeStep(
                        line=handler.lineno,
                        indent=indent,
                        text=f"ON ERROR {exc_name}{alias}:",
                    )
                )
                _walk_body(handler.body, indent + 1, steps)
            if stmt.orelse:
                steps.append(
                    PseudocodeStep(line=stmt.orelse[0].lineno, indent=indent, text="IF NO ERROR:")
                )
                _walk_body(stmt.orelse, indent + 1, steps)
            if stmt.finalbody:
                steps.append(
                    PseudocodeStep(line=stmt.finalbody[0].lineno, indent=indent, text="FINALLY:")
                )
                _walk_body(stmt.finalbody, indent + 1, steps)

        elif isinstance(stmt, (ast.With, ast.AsyncWith)):
            items = ", ".join(
                f"{_expr(i.context_expr)} as {_expr(i.optional_vars)}"
                if i.optional_vars
                else _expr(i.context_expr)
                for i in stmt.items
            )
            steps.append(
                PseudocodeStep(line=line, indent=indent, text=f"OPEN / USE {items}:")
            )
            _walk_body(stmt.body, indent + 1, steps)

        elif isinstance(stmt, ast.Expr):
            if isinstance(stmt.value, ast.Constant) and isinstance(stmt.value.value, str):
                continue  # skip docstrings
            steps.append(
                PseudocodeStep(line=line, indent=indent, text=f"EVALUATE {_expr(stmt.value)}")
            )

        elif isinstance(stmt, ast.Delete):
            targets = ", ".join(_expr(t) for t in stmt.targets)
            steps.append(PseudocodeStep(line=line, indent=indent, text=f"DELETE {targets}"))

        elif isinstance(stmt, (ast.Global, ast.Nonlocal)):
            scope = "GLOBAL" if isinstance(stmt, ast.Global) else "NONLOCAL"
            steps.append(
                PseudocodeStep(
                    line=line,
                    indent=indent,
                    text=f"USE {scope} {', '.join(stmt.names)}",
                )
            )

        else:
            try:
                raw = ast.unparse(stmt).splitlines()[0]
            except Exception:
                raw = type(stmt).__name__
            steps.append(PseudocodeStep(line=line, indent=indent, text=raw))


def _ast_pseudocode(code: str) -> PseudocodeResponse:
    if not code.strip():
        return PseudocodeResponse(
            status="ok",
            source="ast",
            summary="No code provided yet.",
            steps=[],
            plain_text="",
        )

    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        err_line = exc.lineno or 1
        msg = exc.msg or "syntax error"
        text = f"L{err_line}: SYNTAX ERROR — Python could not parse this line ({msg})."
        return PseudocodeResponse(
            status="error",
            source="ast",
            summary=f"Could not convert to pseudocode due to a syntax error on line {err_line}: {msg}.",
            steps=[
                PseudocodeStep(
                    line=err_line,
                    indent=0,
                    text=f"SYNTAX ERROR — cannot parse ({msg})",
                )
            ],
            plain_text=text,
        )

    steps: list[PseudocodeStep] = []
    _walk_body(tree.body, 0, steps)

    fn_names = [n.name for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]
    if fn_names:
        summary = (
            f"Plain-English walkthrough of your current code defining "
            f"{', '.join(fn_names)} ({len(steps)} step{'s' if len(steps) != 1 else ''})."
        )
    else:
        summary = (
            f"Plain-English walkthrough of your current code "
            f"({len(steps)} step{'s' if len(steps) != 1 else ''})."
        )

    plain_text = "\n".join(
        f"{'  ' * s.indent}{s.text}  [L{s.line}]" for s in steps
    )
    return PseudocodeResponse(
        status="ok",
        source="ast",
        summary=summary,
        steps=steps,
        plain_text=plain_text,
    )


def _normalize_llm_response(data: dict[str, Any], code: str) -> PseudocodeResponse:
    raw_steps = data.get("steps")
    if not isinstance(raw_steps, list) or not raw_steps:
        return _ast_pseudocode(code)

    total_lines = max(1, len(code.splitlines()))
    steps: list[PseudocodeStep] = []
    for item in raw_steps:
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        line = int(item.get("line") or 1)
        line = max(1, min(total_lines, line))
        indent = max(0, min(8, int(item.get("indent") or 0)))
        steps.append(PseudocodeStep(line=line, indent=indent, text=text))

    if not steps:
        return _ast_pseudocode(code)

    summary = str(data.get("summary") or "Plain-English walkthrough of your current code.").strip()
    plain_text = "\n".join(
        f"{'  ' * s.indent}{s.text}  [L{s.line}]" for s in steps
    )
    return PseudocodeResponse(
        status="ok",
        source="llm",
        summary=summary,
        steps=steps,
        plain_text=plain_text,
    )


def _call_groq(code: str, api_key: str) -> PseudocodeResponse:
    payload = {
        "model": "openai/gpt-oss-20b",
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {
                "role": "user",
                "content": f"Translate this Python code faithfully (do NOT fix any bugs):\n```python\n{code}\n```",
            },
        ],
    }
    http_req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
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
    return _normalize_llm_response(json.loads(content), code)


def _call_gemini(code: str, api_key: str) -> PseudocodeResponse:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key={api_key}"
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": f"Translate this Python code faithfully (do NOT fix any bugs):\n```python\n{code}\n```"
                    }
                ],
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }
    http_req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(http_req, timeout=20) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    text = raw["candidates"][0]["content"]["parts"][0]["text"]
    return _normalize_llm_response(json.loads(text), code)


def generate_pseudocode(code: str) -> PseudocodeResponse:
    if not code.strip():
        return _ast_pseudocode(code)

    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if groq_key:
        try:
            return _call_groq(code, groq_key)
        except Exception as exc:
            print(f"[pseudocode] Groq error: {type(exc).__name__}: {exc}", flush=True)

    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if gemini_key:
        try:
            return _call_gemini(code, gemini_key)
        except Exception as exc:
            print(f"[pseudocode] Gemini error: {type(exc).__name__}: {exc}", flush=True)

    return _ast_pseudocode(code)

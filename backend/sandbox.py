from __future__ import annotations

import ast
import builtins
import io
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from typing import Any

SAFE_MODULES = {
    "math",
    "cmath",
    "decimal",
    "fractions",
    "random",
    "statistics",
    "itertools",
    "functools",
    "operator",
    "collections",
    "heapq",
    "bisect",
    "array",
    "copy",
    "enum",
    "string",
    "re",
    "difflib",
    "datetime",
    "time",
    "json",
    "typing",
    "dataclasses",
    "abc",
    "numbers",
}

FORBIDDEN_BUILTINS = {
    "open",
    "eval",
    "exec",
    "compile",
    "globals",
    "locals",
    "vars",
    "dir",
    "getattr",
    "setattr",
    "delattr",
    "input",
    "breakpoint",
    "memoryview",
}

FORBIDDEN_ATTRS = {
    "__subclasses__",
    "__bases__",
    "__mro__",
    "__class__",
    "__globals__",
    "__builtins__",
    "__code__",
    "__closure__",
    "__dict__",
}

SAFE_BUILTINS: dict[str, Any] = {
    "abs": abs,
    "all": all,
    "any": any,
    "bool": bool,
    "dict": dict,
    "enumerate": enumerate,
    "filter": filter,
    "float": float,
    "int": int,
    "isinstance": isinstance,
    "len": len,
    "list": list,
    "map": map,
    "max": max,
    "min": min,
    "range": range,
    "reversed": reversed,
    "round": round,
    "set": set,
    "sorted": sorted,
    "str": str,
    "sum": sum,
    "tuple": tuple,
    "type": type,
    "zip": zip,
    "Exception": Exception,
    "ValueError": ValueError,
    "IndexError": IndexError,
    "KeyError": KeyError,
    "TypeError": TypeError,
    "ZeroDivisionError": ZeroDivisionError,
    "True": True,
    "False": False,
    "None": None,
}


SUSPECT_BUILTINS: dict[str, Any] = {
    "list": list,
    "dict": dict,
    "set": set,
    "str": str,
    "int": int,
    "float": float,
    "tuple": tuple,
    "sum": sum,
    "len": len,
    "max": max,
    "min": min,
}


class SandboxTimeoutError(Exception):
    pass


class SandboxStepLimitError(Exception):
    pass


class SandboxSecurityError(Exception):
    def __init__(
        self,
        message: str,
        line: int = 1,
        restricted_module: str | None = None,
    ) -> None:
        super().__init__(message)
        self.line = line
        self.restricted_module = restricted_module


@dataclass
class TraceEvent:
    step: int
    line: int
    func_name: str
    locals_snapshot: dict[str, str]


@dataclass
class ReturnEvent:
    line: int
    func_name: str
    value_repr: str
    builtin_name: str | None
    locals_snapshot: dict[str, str]


@dataclass
class SandboxResult:
    parsed_ast: ast.Module | None = None
    syntax_errors: list[tuple[int, str]] = field(default_factory=list)
    security_errors: list[tuple[int, str, str | None]] = field(default_factory=list)
    runtime_error: tuple[int, str, str] | None = None  # (line, exc_type, message)
    timed_out: bool = False
    step_limit_exceeded: bool = False
    steps_executed: int = 0
    elapsed_ms: float = 0.0
    events: list[TraceEvent] = field(default_factory=list)
    return_events: list[ReturnEvent] = field(default_factory=list)
    line_hits: dict[int, int] = field(default_factory=dict)
    repeated_state: tuple[int, dict[str, str]] | None = None
    stdout: str = ""


def _format_val(val: Any, max_len: int = 48) -> str:
    try:
        text = repr(val)
    except Exception:
        text = f"<{type(val).__name__}>"
    if len(text) > max_len:
        return text[: max_len - 3] + "..."
    return text


def _snapshot_locals(frame_locals: dict[str, Any]) -> dict[str, str]:
    snap: dict[str, str] = {}
    for k, v in frame_locals.items():
        if k.startswith("__") or callable(v):
            continue
        snap[k] = _format_val(v)
    return snap


def _safe_import(
    name: str,
    globals: Any = None,
    locals: Any = None,
    fromlist: tuple[str, ...] = (),
    level: int = 0,
) -> Any:
    root = name.split(".")[0]
    if level != 0 or root not in SAFE_MODULES:
        raise ImportError(
            f"You cannot use the '{root}' module in the SocraticTrace sandbox."
        )
    return builtins.__import__(name, globals, locals, fromlist, level)


def _collect_ast_security_errors(
    tree: ast.AST,
) -> list[tuple[int, str, str | None]]:
    errors: list[tuple[int, str, str | None]] = []
    seen: set[tuple[int, str]] = set()
    for node in ast.walk(tree):
        line = getattr(node, "lineno", 1)
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in SAFE_MODULES:
                    key = (line, f"mod:{root}")
                    if key not in seen:
                        seen.add(key)
                        errors.append(
                            (
                                line,
                                f"You cannot use the '{root}' module in the SocraticTrace sandbox.",
                                root,
                            )
                        )
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if node.level != 0 or not root or root not in SAFE_MODULES:
                mod_name = root or "<relative>"
                key = (line, f"mod:{mod_name}")
                if key not in seen:
                    seen.add(key)
                    errors.append(
                        (
                            line,
                            f"You cannot use the '{mod_name}' module in the SocraticTrace sandbox.",
                            mod_name,
                        )
                    )
        elif isinstance(node, ast.Attribute) and node.attr in FORBIDDEN_ATTRS:
            key = (line, f"attr:{node.attr}")
            if key not in seen:
                seen.add(key)
                errors.append(
                    (
                        line,
                        f"Access to restricted attribute '{node.attr}' is disabled.",
                        None,
                    )
                )
        elif isinstance(node, ast.Name) and node.id in FORBIDDEN_BUILTINS:
            key = (line, f"builtin:{node.id}")
            if key not in seen:
                seen.add(key)
                errors.append(
                    (
                        line,
                        f"Call or reference to restricted builtin '{node.id}' is disabled.",
                        None,
                    )
                )
    return errors


_COLON_HEADER_PREFIXES = (
    "def ",
    "async def ",
    "if ",
    "elif ",
    "else",
    "for ",
    "async for ",
    "while ",
    "try",
    "except",
    "finally",
    "with ",
    "async with ",
    "class ",
)


def _patch_syntax_line(lines: list[str], err_line: int, tried_colon: set[int]) -> bool:
    """Best-effort patch of a broken line while preserving exact line count."""
    idx = err_line - 1
    if idx < 0 or idx >= len(lines):
        return False
    raw = lines[idx]
    stripped = raw.strip()
    indent = raw[: len(raw) - len(raw.lstrip(" \t"))]

    if (
        err_line not in tried_colon
        and stripped.startswith(_COLON_HEADER_PREFIXES)
        and not stripped.endswith(":")
    ):
        tried_colon.add(err_line)
        lines[idx] = raw.rstrip() + ":"
        return True

    if stripped == "pass":
        return False
    lines[idx] = f"{indent}pass"
    return True


def run_sandboxed_trace(
    code: str,
    timeout_seconds: float = 2.0,
    max_steps: int = 500,
) -> SandboxResult:
    result = SandboxResult()

    repaired_lines = code.splitlines()
    tried_colon: set[int] = set()
    tree: ast.Module | None = None

    for _ in range(10):
        candidate = "\n".join(repaired_lines)
        try:
            tree = ast.parse(candidate, filename="<student_trace>", mode="exec")
            break
        except SyntaxError as exc:
            err_line = exc.lineno or 1
            err_msg = exc.msg or "invalid syntax"
            if not any(ln == err_line for ln, _ in result.syntax_errors):
                result.syntax_errors.append((err_line, err_msg))
            if not _patch_syntax_line(repaired_lines, err_line, tried_colon):
                # Fallback: try masking the previous line if error was reported on next line
                if err_line > 1 and _patch_syntax_line(
                    repaired_lines, err_line - 1, tried_colon
                ):
                    continue
                break

    result.parsed_ast = tree
    if tree is not None:
        result.security_errors = _collect_ast_security_errors(tree)

    # Skip live sys.settrace execution if original code had syntax errors or security blocks
    if result.syntax_errors or result.security_errors or tree is None:
        return result

    compiled = compile(tree, "<student_trace>", "exec")
    stdout_buf = io.StringIO()

    def safe_print(*args: Any, **kwargs: Any) -> None:
        kwargs.pop("file", None)
        print(*args, file=stdout_buf, **kwargs)

    builtins_dict = dict(SAFE_BUILTINS)
    builtins_dict["print"] = safe_print
    builtins_dict["__import__"] = _safe_import
    exec_globals: dict[str, Any] = {"__builtins__": builtins_dict}

    start_time = time.monotonic()
    line_counter: Counter[int] = Counter()
    state_counter: Counter[tuple[int, tuple[tuple[str, str], ...]]] = Counter()
    last_line = 1

    def tracer(frame, event, arg):  # type: ignore[no-untyped-def]
        nonlocal last_line
        if frame.f_code.co_filename != "<student_trace>":
            return None

        if time.monotonic() - start_time > timeout_seconds:
            raise SandboxTimeoutError("Execution exceeded time limit")

        if event == "line":
            last_line = frame.f_lineno
            result.steps_executed += 1
            if result.steps_executed > max_steps:
                raise SandboxStepLimitError("Execution exceeded step budget")

            line_counter[frame.f_lineno] += 1
            snap = _snapshot_locals(frame.f_locals)

            if len(result.events) < 120:
                result.events.append(
                    TraceEvent(
                        step=result.steps_executed,
                        line=frame.f_lineno,
                        func_name=frame.f_code.co_name,
                        locals_snapshot=snap,
                    )
                )

            state_key = (frame.f_lineno, tuple(sorted(snap.items())))
            state_counter[state_key] += 1
            if state_counter[state_key] >= 3 and result.repeated_state is None:
                result.repeated_state = (frame.f_lineno, snap)

        elif event == "return" and frame.f_code.co_name != "<module>":
            builtin_name = next(
                (name for name, obj in SUSPECT_BUILTINS.items() if arg is obj),
                None,
            )
            if len(result.return_events) < 120:
                result.return_events.append(
                    ReturnEvent(
                        line=frame.f_lineno,
                        func_name=frame.f_code.co_name,
                        value_repr=_format_val(arg),
                        builtin_name=builtin_name,
                        locals_snapshot=_snapshot_locals(frame.f_locals),
                    )
                )

        return tracer

    prev_trace = sys.gettrace()
    sys.settrace(tracer)
    try:
        exec(compiled, exec_globals, exec_globals)
    except SandboxTimeoutError:
        result.timed_out = True
    except SandboxStepLimitError:
        result.step_limit_exceeded = True
    except Exception as exc:
        tb = exc.__traceback__
        err_line = last_line
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == "<student_trace>":
                err_line = tb.tb_lineno
            tb = tb.tb_next
        result.runtime_error = (err_line, type(exc).__name__, str(exc))
    finally:
        sys.settrace(prev_trace)
        result.elapsed_ms = round((time.monotonic() - start_time) * 1000, 2)
        result.line_hits = dict(line_counter)
        result.stdout = stdout_buf.getvalue()

    return result

from __future__ import annotations

import ast
import uuid
from dataclasses import dataclass
from typing import Iterable, Literal

from sandbox import SUSPECT_BUILTINS, SandboxResult
from schemas import GateCheck, Position, TraceEdge, TraceNode, TraceResponse


@dataclass
class RedundancyFinding:
    line: int
    node_type: Literal["checkpoint", "misconception"]
    severity: Literal["info", "warning"]
    label: str
    summary: str
    edge_label: str


def _is_noop_stmt(stmt: ast.stmt) -> bool:
    """Return True if stmt is `pass` or `...` (Ellipsis)."""
    if isinstance(stmt, ast.Pass):
        return True
    if (
        isinstance(stmt, ast.Expr)
        and isinstance(stmt.value, ast.Constant)
        and stmt.value.value is Ellipsis
    ):
        return True
    return False


def _find_redundant_patterns(tree: ast.Module) -> list[RedundancyFinding]:
    """Strict AST redundancy analyzer across 7 code-hygiene categories."""
    findings: list[RedundancyFinding] = []
    seen: set[tuple[int, str]] = set()

    def add(f: RedundancyFinding) -> None:
        key = (f.line, f.label)
        if key not in seen:
            seen.add(key)
            findings.append(f)

    # 1. Unused imports & aliases + Duplicate imports
    module_loaded_names: set[str] = {
        n.id
        for n in ast.walk(tree)
        if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)
    }
    seen_imports: dict[str, int] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                bound = alias.asname or alias.name.split(".")[0]
                import_key = f"import:{alias.name}:{bound}"
                if import_key in seen_imports:
                    add(
                        RedundancyFinding(
                            line=node.lineno,
                            node_type="checkpoint",
                            severity="info",
                            label=f"Duplicate Import '{alias.name}' (Line {node.lineno})",
                            summary=(
                                f"'{alias.name}' on line {node.lineno} was already imported on line "
                                f"{seen_imports[import_key]}. Why import the same module twice?"
                            ),
                            edge_label="dup import",
                        )
                    )
                else:
                    seen_imports[import_key] = node.lineno

                if bound not in module_loaded_names:
                    add(
                        RedundancyFinding(
                            line=node.lineno,
                            node_type="checkpoint",
                            severity="info",
                            label=f"Unused Import '{bound}' (Line {node.lineno})",
                            summary=(
                                f"'{bound}' is imported on line {node.lineno} but never referenced. "
                                "Does removing it change how this code executes?"
                            ),
                            edge_label="unused import",
                        )
                    )
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            for alias in node.names:
                if alias.name == "*":
                    continue
                bound = alias.asname or alias.name
                import_key = f"from:{mod}:{alias.name}:{bound}"
                if import_key in seen_imports:
                    add(
                        RedundancyFinding(
                            line=node.lineno,
                            node_type="checkpoint",
                            severity="info",
                            label=f"Duplicate Import '{alias.name}' (Line {node.lineno})",
                            summary=(
                                f"'{alias.name}' from '{mod}' on line {node.lineno} was already imported on line "
                                f"{seen_imports[import_key]}. Is the second import needed?"
                            ),
                            edge_label="dup import",
                        )
                    )
                else:
                    seen_imports[import_key] = node.lineno

                if bound not in module_loaded_names:
                    add(
                        RedundancyFinding(
                            line=node.lineno,
                            node_type="checkpoint",
                            severity="info",
                            label=f"Unused Import '{bound}' (Line {node.lineno})",
                            summary=(
                                f"'{bound}' is imported on line {node.lineno} but never referenced. "
                                "Does removing it change how this code executes?"
                            ),
                            edge_label="unused import",
                        )
                    )

    # Track which ast.If nodes are `elif` children so we don't duplicate chain checks
    elif_child_ids: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.If) and len(node.orelse) == 1 and isinstance(node.orelse[0], ast.If):
            elif_child_ids.add(id(node.orelse[0]))

    for node in ast.walk(tree):
        # 2. No-op branches (if / elif / else containing only pass or ...)
        if isinstance(node, ast.If):
            if len(node.body) == 1 and _is_noop_stmt(node.body[0]):
                noop_line = node.body[0].lineno
                branch_kind = "elif" if id(node) in elif_child_ids else "if"
                add(
                    RedundancyFinding(
                        line=noop_line,
                        node_type="checkpoint",
                        severity="info",
                        label=f"No-op {branch_kind} Branch (Line {noop_line})",
                        summary=(
                            f"The '{branch_kind}' branch at line {noop_line} performs no action. "
                            "What happens to control flow if this empty branch is omitted or inverted?"
                        ),
                        edge_label=f"no-op {branch_kind}",
                    )
                )
            if len(node.orelse) == 1 and _is_noop_stmt(node.orelse[0]):
                noop_line = node.orelse[0].lineno
                add(
                    RedundancyFinding(
                        line=noop_line,
                        node_type="checkpoint",
                        severity="info",
                        label=f"No-op else Branch (Line {noop_line})",
                        summary=(
                            f"The 'else' branch ending at line {noop_line} performs no action. "
                            "What changes in program behavior if this empty branch is removed?"
                        ),
                        edge_label="no-op else",
                    )
                )

            # Constant truthiness (if True: / if False:)
            if isinstance(node.test, ast.Constant) and isinstance(node.test.value, bool):
                val = node.test.value
                add(
                    RedundancyFinding(
                        line=node.lineno,
                        node_type="checkpoint",
                        severity="warning",
                        label=f"Constant Condition 'if {val}' (Line {node.lineno})",
                        summary=(
                            f"Line {node.lineno} tests a constant '{val}' condition that never changes at runtime. "
                            "Why is a conditional branch needed when the outcome is always fixed?"
                        ),
                        edge_label=f"if {val}",
                    )
                )

            # Duplicate conditions in an if/elif chain
            if id(node) not in elif_child_ids:
                seen_tests: dict[str, int] = {}
                cur: ast.If | None = node
                while cur is not None:
                    test_dump = ast.dump(cur.test)
                    if test_dump in seen_tests:
                        add(
                            RedundancyFinding(
                                line=cur.lineno,
                                node_type="checkpoint",
                                severity="warning",
                                label=f"Duplicate Branch Condition (Line {cur.lineno})",
                                summary=(
                                    f"The condition on line {cur.lineno} is identical to line {seen_tests[test_dump]}. "
                                    "Can this branch ever execute if the earlier branch already matched?"
                                ),
                                edge_label="dup condition",
                            )
                        )
                    else:
                        seen_tests[test_dump] = cur.lineno
                    cur = (
                        cur.orelse[0]
                        if len(cur.orelse) == 1 and isinstance(cur.orelse[0], ast.If)
                        else None
                    )

        elif isinstance(node, (ast.For, ast.While, ast.Try)):
            if len(node.orelse) == 1 and _is_noop_stmt(node.orelse[0]):
                noop_line = node.orelse[0].lineno
                add(
                    RedundancyFinding(
                        line=noop_line,
                        node_type="checkpoint",
                        severity="info",
                        label=f"No-op else Branch (Line {noop_line})",
                        summary=(
                            f"The 'else' branch ending at line {noop_line} performs no action. "
                            "Does removing it change how this block behaves?"
                        ),
                        edge_label="no-op else",
                    )
                )

        # 3. Redundant boolean checks (== True, != False, == False, != True)
        if isinstance(node, ast.Compare) and any(
            isinstance(op, (ast.Eq, ast.NotEq)) for op in node.ops
        ):
            operands = [node.left, *node.comparators]
            bool_const = next(
                (
                    op.value
                    for op in operands
                    if isinstance(op, ast.Constant) and isinstance(op.value, bool)
                ),
                None,
            )
            if bool_const is not None:
                add(
                    RedundancyFinding(
                        line=node.lineno,
                        node_type="checkpoint",
                        severity="info",
                        label=f"Redundant Boolean Check (Line {node.lineno})",
                        summary=(
                            f"Line {node.lineno} compares a value directly to {bool_const}. "
                            f"Since the expression already evaluates to a boolean, what does comparing it with {bool_const} add?"
                        ),
                        edge_label="redundant bool",
                    )
                )

        # Double negation: not not x
        if (
            isinstance(node, ast.UnaryOp)
            and isinstance(node.op, ast.Not)
            and isinstance(node.operand, ast.UnaryOp)
            and isinstance(node.operand.op, ast.Not)
        ):
            add(
                RedundancyFinding(
                    line=node.lineno,
                    node_type="checkpoint",
                    severity="info",
                    label=f"Double Negation 'not not' (Line {node.lineno})",
                    summary=(
                        f"Line {node.lineno} applies 'not' twice in a row. "
                        "How does the truth value of this expression differ without the double negation?"
                    ),
                    edge_label="not not",
                )
            )

        # Self-assignment: x = x
        if (
            isinstance(node, ast.Assign)
            and len(node.targets) == 1
            and isinstance(node.targets[0], ast.Name)
            and isinstance(node.value, ast.Name)
            and node.targets[0].id == node.value.id
        ):
            var_id = node.targets[0].id
            add(
                RedundancyFinding(
                    line=node.lineno,
                    node_type="checkpoint",
                    severity="warning",
                    label=f"Self-Assignment '{var_id} = {var_id}' (Line {node.lineno})",
                    summary=(
                        f"Line {node.lineno} assigns '{var_id}' back to itself. "
                        "Did you intend to assign a different expression or variable here?"
                    ),
                    edge_label="self-assign",
                )
            )

    # 4. Unused local variables & parameters (function scope + module scope)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            all_params = (
                list(node.args.posonlyargs)
                + list(node.args.args)
                + list(node.args.kwonlyargs)
            )
            if node.args.vararg:
                all_params.append(node.args.vararg)
            if node.args.kwarg:
                all_params.append(node.args.kwarg)

            param_lines = {
                a.arg: a.lineno
                for a in all_params
                if a.arg not in {"_", "self", "cls"}
            }
            assigned_locals: dict[str, int] = {}
            loaded_names: set[str] = set()
            for inner in ast.walk(node):
                if isinstance(inner, ast.Name):
                    if isinstance(inner.ctx, ast.Store):
                        if inner.id != "_" and inner.id not in param_lines:
                            assigned_locals.setdefault(inner.id, inner.lineno)
                    elif isinstance(inner.ctx, ast.Load):
                        loaded_names.add(inner.id)

            for param_name, p_line in param_lines.items():
                if param_name not in loaded_names:
                    add(
                        RedundancyFinding(
                            line=p_line,
                            node_type="checkpoint",
                            severity="info",
                            label=f"Unused Parameter '{param_name}' (Line {p_line})",
                            summary=(
                                f"Parameter '{param_name}' in '{node.name}' (line {p_line}) is never read in the function body. "
                                "Did you mean to use it in the logic, or is it unnecessary?"
                            ),
                            edge_label="unused param",
                        )
                    )

            for var_name, assign_line in assigned_locals.items():
                if var_name not in loaded_names:
                    add(
                        RedundancyFinding(
                            line=assign_line,
                            node_type="checkpoint",
                            severity="warning",
                            label=f"Unused Local Variable '{var_name}' (Line {assign_line})",
                            summary=(
                                f"Variable '{var_name}' is assigned at line {assign_line} in '{node.name}', "
                                f"but never read afterward. Is '{var_name}' missing from a calculation or return, or is it unused?"
                            ),
                            edge_label="unused var",
                        )
                    )

    # Module-level unused variables (top-level assignments not read anywhere in module)
    module_assigned: dict[str, int] = {}
    for stmt in tree.body:
        if isinstance(stmt, ast.Assign):
            for tgt in stmt.targets:
                if isinstance(tgt, ast.Name) and tgt.id != "_":
                    module_assigned.setdefault(tgt.id, stmt.lineno)
        elif isinstance(stmt, ast.AnnAssign) and isinstance(stmt.target, ast.Name):
            if stmt.target.id != "_" and stmt.value is not None:
                module_assigned.setdefault(stmt.target.id, stmt.lineno)
    for var_name, assign_line in module_assigned.items():
        if var_name not in module_loaded_names:
            add(
                RedundancyFinding(
                    line=assign_line,
                    node_type="checkpoint",
                    severity="warning",
                    label=f"Unused Variable '{var_name}' (Line {assign_line})",
                    summary=(
                        f"Top-level variable '{var_name}' is assigned at line {assign_line} but never read afterward. "
                        "Is it missing from a print or function call?"
                    ),
                    edge_label="unused var",
                )
            )

    # 5. Unreachable statements & 6. Redundant standalone `pass` in non-empty blocks
    def scan_block(stmts: list[ast.stmt]) -> None:
        terminated_by: str | None = None
        for stmt in stmts:
            if terminated_by is not None:
                add(
                    RedundancyFinding(
                        line=stmt.lineno,
                        node_type="checkpoint",
                        severity="warning",
                        label=f"Unreachable Statement (Line {stmt.lineno})",
                        summary=(
                            f"Line {stmt.lineno} immediately follows an unconditional '{terminated_by}' in the same block. "
                            f"Under what execution path could control flow ever reach line {stmt.lineno}?"
                        ),
                        edge_label="unreachable",
                    )
                )
                continue
            if isinstance(stmt, ast.Pass) and len(stmts) > 1:
                add(
                    RedundancyFinding(
                        line=stmt.lineno,
                        node_type="checkpoint",
                        severity="info",
                        label=f"Redundant 'pass' Statement (Line {stmt.lineno})",
                        summary=(
                            f"Line {stmt.lineno} is a standalone 'pass' inside a block that already contains other statements. "
                            "What effect does this 'pass' have at runtime?"
                        ),
                        edge_label="redundant pass",
                    )
                )
            if isinstance(stmt, ast.Return):
                terminated_by = "return"
            elif isinstance(stmt, ast.Break):
                terminated_by = "break"
            elif isinstance(stmt, ast.Continue):
                terminated_by = "continue"
            elif isinstance(stmt, ast.Raise):
                terminated_by = "raise"
            for child_attr in ("body", "orelse", "finalbody"):
                child = getattr(stmt, child_attr, None)
                if isinstance(child, list) and child:
                    scan_block(child)
            if isinstance(stmt, ast.Try):
                for handler in stmt.handlers:
                    scan_block(handler.body)

    scan_block(tree.body)
    findings.sort(key=lambda f: f.line)
    return findings


def _find_static_builtin_returns(tree: ast.Module) -> list[tuple[int, str, str]]:
    """Find `return <builtin>` in functions where `<builtin>` is not shadowed locally."""
    hits: list[tuple[int, str, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            assigned: set[str] = {arg.arg for arg in node.args.args}
            for inner in ast.walk(node):
                if isinstance(inner, ast.Name) and isinstance(inner.ctx, ast.Store):
                    assigned.add(inner.id)
            for inner in ast.walk(node):
                if (
                    isinstance(inner, ast.Return)
                    and isinstance(inner.value, ast.Name)
                    and inner.value.id in SUSPECT_BUILTINS
                    and inner.value.id not in assigned
                ):
                    hits.append((inner.lineno, node.name, inner.value.id))
    return hits


def _find_static_loop_stalls(tree: ast.Module) -> list[tuple[int, str, str]]:
    """Detect static pointer-stall patterns like `while left < right:` with `left = mid`."""
    hits: list[tuple[int, str, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.While) and isinstance(node.test, ast.Compare):
            if (
                len(node.test.ops) == 1
                and isinstance(node.test.ops[0], ast.Lt)
                and isinstance(node.test.left, ast.Name)
                and len(node.test.comparators) == 1
                and isinstance(node.test.comparators[0], ast.Name)
            ):
                left_var = node.test.left.id
                right_var = node.test.comparators[0].id
                for inner in ast.walk(node):
                    if (
                        isinstance(inner, ast.Assign)
                        and len(inner.targets) == 1
                        and isinstance(inner.targets[0], ast.Name)
                        and isinstance(inner.value, ast.Name)
                    ):
                        lhs = inner.targets[0].id
                        rhs = inner.value.id
                        if lhs in {left_var, right_var} and rhs != lhs:
                            hits.append((inner.lineno, lhs, rhs))
    return hits


def _find_loop_info(tree: ast.Module, hot_lines: dict[int, int]) -> tuple[int | None, int | None]:
    """Locate the hottest loop header line and the most-executed assignment inside it."""
    best_loop_line: int | None = None
    best_loop_hits = 0
    best_assign_line: int | None = None
    best_assign_hits = 0

    for node in ast.walk(tree):
        if isinstance(node, (ast.While, ast.For)):
            hits = hot_lines.get(node.lineno, 0)
            if hits >= best_loop_hits:
                best_loop_hits = hits
                best_loop_line = node.lineno
                for inner in ast.walk(node):
                    if isinstance(inner, (ast.Assign, ast.AugAssign)):
                        ahits = hot_lines.get(inner.lineno, 0)
                        if ahits == 0:
                            continue
                        # Prefer simple variable reassignments (e.g. left = mid) over top-of-loop expressions
                        is_simple_rebind = isinstance(inner, ast.Assign) and isinstance(
                            inner.value, ast.Name
                        )
                        score = ahits + (1000 if is_simple_rebind else 0)
                        if score > best_assign_hits:
                            best_assign_hits = score
                            best_assign_line = inner.lineno

    return best_loop_line, best_assign_line


def _format_vars(snap: dict[str, str]) -> str:
    if not snap:
        return "no local variables captured"
    pairs = [f"{k}={v}" for k, v in list(snap.items())[:5]]
    return ", ".join(pairs)


def _detect_pointer_stall_var(code_lines: list[str], line_no: int) -> str | None:
    if 1 <= line_no <= len(code_lines):
        line = code_lines[line_no - 1].strip()
        if "=" in line and not line.startswith(("if ", "elif ", "while ")):
            lhs = line.split("=", 1)[0].strip()
            return lhs or None
    return None


def analyze_trace(code: str, language: str, sandbox: SandboxResult) -> TraceResponse:
    trace_id = f"trc_{uuid.uuid4().hex[:8]}"
    code_lines = code.splitlines()
    total_lines = max(len(code_lines), 1)

    # 1 & 2. Single-Pass Syntax + Security + Static AST Collection (when live execution is skipped)
    if sandbox.syntax_errors or sandbox.security_errors:
        collected: list[tuple[int, str, str, str, str, str]] = []
        # tuple: (line, node_type, severity, label, summary, edge_label)

        for err_line, err_msg in sandbox.syntax_errors:
            collected.append(
                (
                    err_line,
                    "misconception",
                    "error",
                    f"Syntax Error on Line {err_line}",
                    (
                        f"Python could not parse line {err_line} ({err_msg}). "
                        "Check matching delimiters, colons, or indentation level at this line."
                    ),
                    "syntax error",
                )
            )

        for sec_line, sec_msg, mod in sandbox.security_errors:
            if mod:
                label = f"Restricted Module: {mod}"
                summary = (
                    f"You cannot use the '{mod}' module in the SocraticTrace sandbox. "
                    "Can you express this logic using standard Python data structures or an allowed stdlib module?"
                )
                edge_label = f"blocked {mod}"
            else:
                label = "Restricted Sandbox Operation"
                summary = f"{sec_msg} Can you express this logic using standard Python data structures?"
                edge_label = "restricted"
            collected.append(
                (sec_line, "misconception", "error", label, summary, edge_label)
            )

        tree = sandbox.parsed_ast
        if tree is not None:
            for ret_line, func_name, builtin_name in _find_static_builtin_returns(tree):
                collected.append(
                    (
                        ret_line,
                        "misconception",
                        "warning",
                        f"Built-in Returned Instead of Value (Line {ret_line})",
                        (
                            f"Line {ret_line} in '{func_name}' returns the built-in '{builtin_name}' itself. "
                            "Did you intend to return a local variable or computed result instead of the built-in name?"
                        ),
                        f"returns {builtin_name}",
                    )
                )

            for stall_line, lhs, rhs in _find_static_loop_stalls(tree):
                collected.append(
                    (
                        stall_line,
                        "misconception",
                        "error",
                        f"Potential Loop Pointer Stall (Line {stall_line})",
                        (
                            f"At line {stall_line}, '{lhs}' is assigned directly to '{rhs}' inside a '<' loop. "
                            f"If '{rhs}' equals '{lhs}' on a 2-element window, does the search interval shrink?"
                        ),
                        "pointer stall",
                    )
                )

            for f in _find_redundant_patterns(tree):
                # Avoid duplicating a line already masked as a syntax error
                if any(ln == f.line for ln, _ in sandbox.syntax_errors):
                    continue
                collected.append(
                    (
                        f.line,
                        f.node_type,
                        f.severity,
                        f.label,
                        f.summary,
                        f.edge_label,
                    )
                )

        collected.sort(key=lambda item: item[0])

        # Fast-path: if there is a single security error and no syntax/static findings, keep clean root node
        if (
            not sandbox.syntax_errors
            and len(collected) == 1
            and sandbox.security_errors
        ):
            ln, ntype, sev, lbl, summ, _ = collected[0]
            nodes = [
                TraceNode(
                    id="n1",
                    type=ntype,  # type: ignore[arg-type]
                    line=ln,
                    label=lbl,
                    summary=summ,
                    severity=sev,  # type: ignore[arg-type]
                    position=Position(x=80, y=100),
                )
            ]
            edges: list[TraceEdge] = []
        else:
            skip_reason = (
                "Live sys.settrace execution was skipped due to syntax errors; static AST checks completed."
                if sandbox.syntax_errors
                else "Live sys.settrace execution was halted by sandbox policy; static AST checks completed."
            )
            nodes = [
                TraceNode(
                    id="n1",
                    type="checkpoint",
                    line=collected[0][0] if collected else 1,
                    label=(
                        "Live Execution Skipped (Syntax Error)"
                        if sandbox.syntax_errors
                        else "Sandbox Policy Check"
                    ),
                    summary=skip_reason,
                    severity="warning",
                    position=Position(x=40, y=90),
                )
            ]
            edges = []
            for idx, (ln, ntype, sev, lbl, summ, elabel) in enumerate(collected):
                nid = f"n{idx + 2}"
                nodes.append(
                    TraceNode(
                        id=nid,
                        type=ntype,  # type: ignore[arg-type]
                        line=ln,
                        label=lbl,
                        summary=summ,
                        severity=sev,  # type: ignore[arg-type]
                        position=Position(x=360, y=20 + idx * 165),
                    )
                )
                edges.append(
                    TraceEdge(
                        id=f"e1-{idx + 2}",
                        source="n1",
                        target=nid,
                        animated=sev in {"error", "warning"},
                        label=elabel,
                    )
                )

        syntax_status = "fail" if sandbox.syntax_errors else "pass"
        syntax_msg = (
            f"{len(sandbox.syntax_errors)} syntax error(s) found (lines {', '.join(str(ln) for ln, _ in sandbox.syntax_errors)})."
            if sandbox.syntax_errors
            else f"Parsed {total_lines} lines cleanly."
        )
        budget_status = "fail" if sandbox.security_errors else "pass"
        budget_msg = (
            "Execution halted by sandbox security policy."
            if sandbox.security_errors
            else "0 sandbox steps consumed; static AST analysis completed."
        )
        gate_checks = [
            GateCheck(
                id="syntax",
                label="Python AST Syntax Valid",
                status=syntax_status,  # type: ignore[arg-type]
                message=syntax_msg,
            ),
            GateCheck(
                id="anchors",
                label="Misconception Anchors Linked",
                status="warn",
                message=f"{len(collected)} diagnostic node(s) anchored across lines {', '.join(str(c[0]) for c in collected)}.",
            ),
            GateCheck(
                id="budget",
                label="Sandbox Step & Token Budget",
                status=budget_status,  # type: ignore[arg-type]
                message=budget_msg,
            ),
        ]
        return TraceResponse(
            trace_id=trace_id,
            status="error",
            language="python",
            nodes=nodes,
            edges=edges,
            gate_checks=gate_checks,
        )

    nodes: list[TraceNode] = []
    edges: list[TraceEdge] = []
    tree = sandbox.parsed_ast

    entry_line = sandbox.events[0].line if sandbox.events else 1
    entry_vars = _format_vars(sandbox.events[0].locals_snapshot) if sandbox.events else "module start"
    nodes.append(
        TraceNode(
            id="n1",
            type="execution",
            line=entry_line,
            label=f"Trace Entry (Line {entry_line})",
            summary=f"Execution began at line {entry_line} ({entry_vars}).",
            severity="info",
            position=Position(x=40, y=90),
        )
    )

    redundancy_findings = _find_redundant_patterns(tree) if tree else []

    # 3. Infinite Loop / Pointer Stall (timeout, step limit, or repeated identical state)
    if sandbox.timed_out or sandbox.step_limit_exceeded or sandbox.repeated_state is not None:
        loop_line, assign_line = _find_loop_info(tree, sandbox.line_hits) if tree else (None, None)
        repeated_line = sandbox.repeated_state[0] if sandbox.repeated_state is not None else None
        if repeated_line is not None and repeated_line != loop_line:
            stall_line = repeated_line
        else:
            stall_line = assign_line or repeated_line or loop_line or entry_line
        stall_snap = (
            sandbox.repeated_state[1]
            if sandbox.repeated_state is not None
            else (sandbox.events[-1].locals_snapshot if sandbox.events else {})
        )
        var_summary = _format_vars(stall_snap)
        lhs_var = _detect_pointer_stall_var(code_lines, stall_line)

        guard_line = loop_line or stall_line
        nodes.append(
            TraceNode(
                id="n2",
                type="checkpoint",
                line=guard_line,
                label=f"Loop Condition (Line {guard_line})",
                summary=(
                    f"Loop at line {guard_line} ran {sandbox.line_hits.get(guard_line, sandbox.steps_executed)} times. "
                    f"Observed state: {var_summary}. Under what condition does this loop terminate?"
                ),
                severity="warning",
                position=Position(x=340, y=20),
            )
        )
        edges.append(
            TraceEdge(
                id="e1-2",
                source="n1",
                target="n2",
                animated=False,
                label="enter loop",
            )
        )

        stall_question = (
            f"At line {stall_line}, {lhs_var} is updated while state is ({var_summary}). "
            f"Does the loop progress toward termination on the next iteration, or does the state repeat?"
            if lhs_var
            else f"State ({var_summary}) repeated at line {stall_line}. Which variable is failing to make progress?"
        )
        nodes.append(
            TraceNode(
                id="n3",
                type="misconception",
                line=stall_line,
                label=f"Infinite Loop / State Stall (Line {stall_line})",
                summary=stall_question,
                severity="error",
                position=Position(x=340, y=200),
            )
        )
        edges.append(
            TraceEdge(
                id="e2-3",
                source="n2",
                target="n3",
                animated=True,
                label="state repeats",
            )
        )

        # Check for trailing return/code never reached because of the stall
        unhit_returns = [
            stmt.lineno
            for node in (ast.walk(tree) if tree else [])
            if isinstance(node, ast.Return) and node.lineno not in sandbox.line_hits
            for stmt in [node]
        ]
        if unhit_returns:
            ur_line = unhit_returns[0]
            nodes.append(
                TraceNode(
                    id="n4",
                    type="execution",
                    line=ur_line,
                    label=f"Unreachable Return (Line {ur_line})",
                    summary=(
                        f"Execution never reached line {ur_line} within {sandbox.steps_executed} steps "
                        "because the preceding loop did not terminate."
                    ),
                    severity="error",
                    position=Position(x=660, y=110),
                )
            )
            edges.append(
                TraceEdge(
                    id="e3-4",
                    source="n3",
                    target="n4",
                    animated=True,
                    label="never reached",
                )
            )

        gate_checks = [
            GateCheck(
                id="syntax",
                label="Python AST Syntax Valid",
                status="pass",
                message=f"Parsed {total_lines} lines with zero syntax errors.",
            ),
            GateCheck(
                id="anchors",
                label="Misconception Anchors Linked",
                status="pass",
                message=f"{len(nodes)} trace nodes anchored across lines {', '.join(str(n.line) for n in nodes)}.",
            ),
            GateCheck(
                id="budget",
                label="Sandbox Step & Token Budget",
                status="warn",
                message=(
                    f"Halted after {sandbox.steps_executed} steps ({sandbox.elapsed_ms} ms) due to repeating loop state."
                ),
            ),
        ]
        return TraceResponse(
            trace_id=trace_id,
            status="ok",
            language="python",
            nodes=nodes,
            edges=edges,
            gate_checks=gate_checks,
        )

    # 4. Runtime Error (e.g. IndexError / Off-by-One, ZeroDivisionError, KeyError)
    if sandbox.runtime_error is not None:
        err_line, exc_type, exc_msg = sandbox.runtime_error
        last_snap = sandbox.events[-1].locals_snapshot if sandbox.events else {}
        var_summary = _format_vars(last_snap)

        if exc_type == "IndexError":
            summary = (
                f"IndexError at line {err_line} ({exc_msg}) with state ({var_summary}). "
                "For a sequence of length N, what is the valid range of indices from 0 to N - 1?"
            )
            label = f"Off-by-One / IndexError (Line {err_line})"
        elif exc_type == "ImportError" and "module in the SocraticTrace sandbox." in exc_msg:
            mod_name = exc_msg.split("'")[1] if "'" in exc_msg else "unknown"
            label = f"Restricted Module: {mod_name}"
            summary = (
                f"You cannot use the '{mod_name}' module in the SocraticTrace sandbox. "
                "Can you express this logic using standard Python data structures or an allowed stdlib module?"
            )
        else:
            summary = (
                f"{exc_type} at line {err_line}: {exc_msg}. "
                f"With state ({var_summary}), which variable value violated this operation's assumption?"
            )
            label = f"Runtime {exc_type} (Line {err_line})"

        nodes.append(
            TraceNode(
                id="n2",
                type="misconception",
                line=err_line,
                label=label,
                summary=summary,
                severity="error",
                position=Position(x=360, y=90),
            )
        )
        edges.append(
            TraceEdge(
                id="e1-2",
                source="n1",
                target="n2",
                animated=True,
                label=exc_type,
            )
        )
        gate_checks = [
            GateCheck(
                id="syntax",
                label="Python AST Syntax Valid",
                status="pass",
                message=f"Parsed {total_lines} lines cleanly.",
            ),
            GateCheck(
                id="anchors",
                label="Misconception Anchors Linked",
                status="pass",
                message=f"Mapped {exc_type} directly to line {err_line}.",
            ),
            GateCheck(
                id="budget",
                label="Sandbox Step & Token Budget",
                status="pass",
                message=f"Executed {sandbox.steps_executed} steps in {sandbox.elapsed_ms} ms.",
            ),
        ]
        return TraceResponse(
            trace_id=trace_id,
            status="ok",
            language="python",
            nodes=nodes,
            edges=edges,
            gate_checks=gate_checks,
        )

    # 5. Silent Semantic Bug: Returning a built-in type/callable instead of a local variable
    builtin_returns = [r for r in sandbox.return_events if r.builtin_name is not None]
    static_builtin_returns = _find_static_builtin_returns(tree) if tree else []

    anchors_status = "pass"
    anchors_message = (
        f"{len(nodes)} trace nodes anchored across {len(sandbox.line_hits)} executed lines."
    )

    if builtin_returns:
        ret = builtin_returns[0]
        var_summary = _format_vars(ret.locals_snapshot)
        nodes.append(
            TraceNode(
                id="n2",
                type="misconception",
                line=ret.line,
                label=f"Built-in Returned Instead of Value (Line {ret.line})",
                summary=(
                    f"Function '{ret.func_name}' returned the built-in '{ret.builtin_name}' "
                    f"({ret.value_repr}) instead of a computed value. "
                    f"Given the local variables in scope ({var_summary}), which variable did you intend to return?"
                ),
                severity="warning",
                position=Position(x=360, y=90),
            )
        )
        edges.append(
            TraceEdge(
                id="e1-2",
                source="n1",
                target="n2",
                animated=True,
                label=f"returned {ret.builtin_name}",
            )
        )
        anchors_status = "warn"
        anchors_message = (
            f"Semantic anomaly on line {ret.line}: '{ret.func_name}' returned built-in "
            f"'{ret.builtin_name}' instead of a local variable."
        )
    elif static_builtin_returns:
        ret_line, func_name, builtin_name = static_builtin_returns[0]
        nodes.append(
            TraceNode(
                id="n2",
                type="misconception",
                line=ret_line,
                label=f"Built-in Returned Instead of Value (Line {ret_line})",
                summary=(
                    f"Line {ret_line} in '{func_name}' returns the built-in '{builtin_name}' itself. "
                    "Did you intend to return a local variable or computed result instead of the built-in name?"
                ),
                severity="warning",
                position=Position(x=360, y=90),
            )
        )
        edges.append(
            TraceEdge(
                id="e1-2",
                source="n1",
                target="n2",
                animated=True,
                label=f"returns {builtin_name}",
            )
        )
        anchors_status = "warn"
        anchors_message = (
            f"Semantic anomaly on line {ret_line}: '{func_name}' returns built-in '{builtin_name}'."
        )
    # 6. Normal execution flow (always preserved) + attach any redundancy findings alongside
    else:
        last_line = sandbox.events[-1].line if sandbox.events else total_lines
        last_vars = _format_vars(sandbox.events[-1].locals_snapshot) if sandbox.events else "completed"
        nodes.append(
            TraceNode(
                id="n2",
                type="checkpoint",
                line=last_line,
                label=f"Execution Completed (Line {last_line})",
                summary=(
                    f"Finished in {sandbox.steps_executed} steps ({last_vars}). "
                    "Does the final state match your expected output for all edge cases?"
                ),
                severity="success",
                position=Position(x=360, y=40),
            )
        )
        edges.append(
            TraceEdge(
                id="e1-2",
                source="n1",
                target="n2",
                animated=False,
                label="completed",
            )
        )
        anchors_message = (
            f"{len(nodes)} trace nodes anchored across {len(sandbox.line_hits)} executed lines."
        )

    if redundancy_findings:
        start_idx = len(nodes) + 1
        for offset, finding in enumerate(redundancy_findings):
            node_num = start_idx + offset
            node_id = f"n{node_num}"
            nodes.append(
                TraceNode(
                    id=node_id,
                    type=finding.node_type,
                    line=finding.line,
                    label=finding.label,
                    summary=finding.summary,
                    severity=finding.severity,
                    position=Position(x=360, y=210 + offset * 165),
                )
            )
            edges.append(
                TraceEdge(
                    id=f"e1-{node_num}",
                    source="n1",
                    target=node_id,
                    animated=finding.severity == "warning",
                    label=finding.edge_label,
                )
            )
        if anchors_status == "pass":
            has_warning = any(f.severity == "warning" for f in redundancy_findings)
            anchors_status = "warn" if has_warning else "pass"
            anchors_message = (
                f"Execution completed with {len(redundancy_findings)} code-hygiene finding(s) across lines "
                f"{', '.join(str(f.line) for f in redundancy_findings)}."
            )

    gate_checks = [
        GateCheck(
            id="syntax",
            label="Python AST Syntax Valid",
            status="pass",
            message=f"Parsed {total_lines} lines cleanly.",
        ),
        GateCheck(
            id="anchors",
            label="Misconception Anchors Linked",
            status=anchors_status,
            message=anchors_message,
        ),
        GateCheck(
            id="budget",
            label="Sandbox Step & Token Budget",
            status="pass",
            message=f"Executed {sandbox.steps_executed} steps in {sandbox.elapsed_ms} ms within 500-step limit.",
        ),
    ]
    return TraceResponse(
        trace_id=trace_id,
        status="ok",
        language="python",
        nodes=nodes,
        edges=edges,
        gate_checks=gate_checks,
    )

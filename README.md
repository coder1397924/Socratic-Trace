cd E:\socratic-trace

@"
# SocraticTrace

An interactive Python debugging and learning IDE built around the **Anti-Spoiler Rule**. Instead of handing students fixed code or direct answers, SocraticTrace traces execution and surfaces targeted Socratic questions tied to exact line numbers.

## Team
* Alok Kumar
* Aayush
* Anyakshi
* Aksha

## Features
* **Live Execution Tracing:** FastAPI backend (`POST /api/trace`) powered by Python's `ast` module and `sys.settrace` returning structured trace telemetry (`trace_id`, `status`, `language`, `nodes`, `edges`, `gate_checks`).
* **Dry-Run Verification Gate:** Pre-flight modal checking *Python AST Syntax Valid*, *Misconception Anchors Linked*, and *Sandbox Step & Token Budget* before execution.
* **Loop & Pointer Stall Detection:** Safely halts repeating loop states (e.g., `binary_search` with `left = mid`) after step limits and anchors hints to exact lines.
* **Silent Semantic Bug Detection:** Flags subtle bugs that do not crash Python, such as returning a built-in type (`return list`) instead of a local variable (`return list_`).
* **Strict AST Redundancy Analyzer:** Detects no-op `if`/`elif`/`else: pass` (or `...`) branches, unused imports/variables, unreachable code after `return`/`break`/`continue`/`raise`, self-assignments, duplicate conditions, redundant boolean checks (`== True`, `!= False`, `not not x`), and standalone `pass` statements alongside the normal execution flow.
* **Default-Deny Sandbox (`SAFE_MODULES`):** Blocks dangerous modules (`os`, `sys`, `subprocess`, etc.) at both the AST stage and runtime via a wrapped `__import__`, while allowing safe standard-library modules (`math`, `collections`, `itertools`, `functools`, `heapq`, `bisect`, `re`, `string`, `typing`, etc.) with clear, module-specific error messages.
* **One-Click Demo Presets:** Built-in `Load Sample` dropdown featuring *Binary Search Pointer Stall*, *Built-in Type Shadowing*, *Strict Redundancy Check*, and *Restricted Import (`os`)*.

## Tech Stack
* **Frontend:** Next.js, TypeScript, Tailwind CSS, Monaco Editor, React Flow, Framer Motion
* **Backend:** Python, FastAPI, Uvicorn, `ast`, `sys.settrace`

## Project Structure
```text
socratic-trace/
├── backend/
│   ├── main.py
│   ├── detector.py
│   ├── sandbox.py
│   ├── schemas.py
│   └── requirements.txt
├── frontend/
│   ├── app/
│   ├── components/
│   └── lib/
├── AGENTS.md
└── DESIGN.md
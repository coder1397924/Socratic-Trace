# AGENTS.md — SocraticTrace Architecture & Agent Rules

> Read this file alongside `DESIGN.md` before writing or modifying any application code.

## 1. Product Goal & Core Constraint (Anti-Spoiler Rule)
SocraticTrace is an AI-assisted debugging workspace that traces student Python code, maps misconceptions onto an interactive React Flow graph, and guides learners via Socratic questioning—**never** by giving away the fixed code.

- **Hard Rule:** No Socratic prompt, hint drawer, or Dry-Run Gate message may output a corrected code snippet, patch, or direct line-by-line solution. Output targeted diagnostic questions, counterexamples, or variable-state prompts only.

## 2. Tech Stack & Layout Contract
- **Frontend:** Next.js / React (TypeScript), Tailwind CSS, `framer-motion` (collapsible sidebar), `react-resizable-panels` (split workspace), `@monaco-editor/react`, `@xyflow/react` (React Flow).
- **Backend:** Python FastAPI service (trace execution via `sys.settrace` in a restricted sandbox, misconception classification, Socratic probe generation).
- **Design Source of Truth:** Follow `DESIGN.md` strictly:
  - `#09090B` canvas (`--bg`), `#111114` surface (`--surface`), `#FAFAFA` text (`--text`), `#FF6A3D` accent (`--accent`).
  - 1px hairline borders (`--line`, `--line2`) and strict 4px/8px spacing grid.
  - Every data-driven pane must implement explicit **Loading**, **Empty**, and **Error** states.

## 3. Shared JSON Contract (Backend → Frontend)
All trace analysis endpoints (`POST /api/trace`) must return this shape so the Monaco Editor, React Flow Graph, and Dry-Run Gate stay in sync:

```json
{
  "trace_id": "string",
  "status": "ok | error",
  "language": "python",
  "nodes": [
    {
      "id": "string",
      "type": "execution | misconception | checkpoint",
      "line": 12,
      "label": "string",
      "summary": "string",
      "severity": "success | warning | error | info",
      "position": { "x": 0, "y": 0 }
    }
  ],
  "edges": [
    {
      "id": "string",
      "source": "string",
      "target": "string",
      "animated": true,
      "label": "string"
    }
  ],
  "gate_checks": [
    {
      "id": "syntax | anchors | budget",
      "label": "string",
      "status": "pass | warn | fail",
      "message": "string"
    }
  ]
}